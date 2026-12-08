// services/omnichannel/channels-setup.js — Kết nối kho tài khoản, kênh Messenger/Zalo OA/Personal Bridge & MinIO cho Hub Đa Mặt Trận (T1404).
// Tuân thủ Điều I (0 gọi gửi trực tiếp ngoài gate), Điều VI (< 220 dòng, 0 dep ngoài), Điều IX (không sửa core/channel-accounts.js).
import { join } from 'node:path';
import { createMultiChannel } from '../../channels/multi-channel.js';
import { createChannel as createZaloBotChannel } from '../../channels/zalo-bot.js';
import { createChannel as createMessengerChannel } from '../../channels/messenger.js';
import { createChannel as createZaloOaChannel } from '../../channels/zalo-oa.js';
import { createChannelAccounts } from '../../core/channel-accounts.js';
import { createMediaArchive } from '../../core/media-minio.js';
import { createPersonalBridgeGateway } from '../../core/personal-bridge-gateway.js';
import { redact } from '../../core/redact.js';

function parseTargets(raw) {
  if (raw instanceof Map) return raw;
  if (raw && typeof raw === 'object') return new Map(Object.entries(raw));
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return new Map(Object.entries(parsed));
    } catch { /* bỏ qua JSON sai */ }
  }
  return new Map();
}

function defaultAccount(id, platform, accessToken, webhookSecret, verifyToken = '') {
  return { accountId: id, platform, accessToken, webhookSecret, verifyToken, enabled: true, updatedAt: 'env' };
}

/** Dựng toàn bộ adapter đa kênh và bộ giải mã tài khoản cho máy chủ hợp nhất. */
export function buildOmnichannelAdapters({
  env = process.env,
  opts = {},
  dataDir = ':memory:',
  webChatChannel,
  getEngine,
  debouncer,
  beforeEngine,
  onTurnDone = null,
  queue,
  now = () => new Date(),
  log = console,
} = {}) {
  let channelAccounts = opts.channelAccounts ?? null;
  if (!channelAccounts && env.CHANNEL_ACCOUNTS_KEY) {
    const caPath = opts.accountsDbPath ?? (dataDir === ':memory:' ? ':memory:' : join(dataDir, 'channel-accounts.db'));
    channelAccounts = createChannelAccounts({ dbPath: caPath, masterKey: env.CHANNEL_ACCOUNTS_KEY, now });
  }

  const messengerCache = new Map();
  const zaloOaCache = new Map();

  function envMessengerAcc(accountId) {
    if (!env.FB_PAGE_TOKEN && !opts.fbPageToken) return null;
    if (accountId && accountId !== 'default' && env.FB_PAGE_ID && accountId !== env.FB_PAGE_ID) return null;
    return {
      ...defaultAccount(accountId || 'default', 'fb_page', opts.fbPageToken ?? env.FB_PAGE_TOKEN, opts.fbAppSecret ?? env.FB_APP_SECRET ?? '', opts.fbVerifyToken ?? env.FB_VERIFY_TOKEN ?? ''),
      _fromEnv: true,
    };
  }

  function envZaloOaAcc(accountId) {
    if (!env.ZALO_OA_ACCESS_TOKEN && !opts.zaloOaToken) return null;
    if (accountId && accountId !== 'default' && env.ZALO_OA_ID && accountId !== env.ZALO_OA_ID) return null;
    return {
      ...defaultAccount(accountId || 'default', 'zalo_oa', opts.zaloOaToken ?? env.ZALO_OA_ACCESS_TOKEN, opts.zaloOaSecret ?? env.ZALO_OA_SECRET ?? ''),
      externalId: env.ZALO_OA_APP_ID || null,
      _fromEnv: true,
    };
  }

  async function getAccount(accountId, arg2 = {}) {
    if (opts.getAccount) return opts.getAccount(accountId, arg2);
    if (channelAccounts) {
      const found = channelAccounts.getAccount(accountId, { includeSecrets: true });
      if (found) return found;
    }
    const platHint = typeof arg2 === 'string' ? arg2 : arg2?.platform;
    if (platHint === 'fb_page' || platHint === 'messenger') return envMessengerAcc(accountId);
    if (platHint === 'zalo_oa' || platHint === 'zalo-oa') return envZaloOaAcc(accountId);
    return envMessengerAcc(accountId) || envZaloOaAcc(accountId);
  }

  async function isExcludedUser(accountId, user) {
    if (opts.isExcludedUser) return opts.isExcludedUser(accountId, user);
    return channelAccounts ? channelAccounts.isExcludedUser(accountId, user) : false;
  }

  const sendTimeoutMs = Number(env.SEND_TIMEOUT_MS) > 0 ? Number(env.SEND_TIMEOUT_MS) : undefined;

  function resolveCachedChannel(cache, platform, accountId, acc) {
    const allowed = platform === 'messenger' ? new Set(['fb_page', 'messenger']) : new Set(['zalo_oa', 'zalo-oa']);
    let effective = acc;
    if (effective?._fromEnv && effective?.platform && !allowed.has(effective.platform)) {
      effective = platform === 'messenger' ? envMessengerAcc(accountId) : envZaloOaAcc(accountId);
    } else if (effective?.platform && !allowed.has(effective.platform)) {
      return null;
    }
    if (!effective?.accessToken) return null;
    const key = `${platform}:${accountId}:${effective.updatedAt || '0'}:${effective.accessToken.slice(-6)}`;
    if (!cache.has(key)) {
      const fetchImpl = opts.channelFetch ?? fetch;
      const timeoutOpt = sendTimeoutMs ? { sendTimeoutMs } : {};
      const ch = platform === 'messenger'
        ? createMessengerChannel({
          pageToken: effective.accessToken,
          appSecret: effective.webhookSecret || '',
          verifyToken: effective.verifyToken || effective.persona?.verifyToken || env.FB_VERIFY_TOKEN || '',
          fetchImpl,
          ...timeoutOpt,
        })
        : createZaloOaChannel({
          oaToken: effective.accessToken,
          oaSecret: effective.webhookSecret || '',
          appId: effective.externalId || effective.appId || effective.persona?.appId || null,
          fetchImpl,
          ...timeoutOpt,
        });
      cache.set(key, ch);
    }
    return cache.get(key);
  }

  const getMessengerChannel = (accountId, acc) => (
    opts.getMessengerChannel
      ? opts.getMessengerChannel(accountId, acc)
      : resolveCachedChannel(messengerCache, 'messenger', accountId, acc || envMessengerAcc(accountId))
  );

  const getZaloOaChannel = (accountId, acc) => (
    opts.getZaloOaChannel
      ? opts.getZaloOaChannel(accountId, acc)
      : resolveCachedChannel(zaloOaCache, 'zalo-oa', accountId, acc || envZaloOaAcc(accountId))
  );

  const bridgeTargets = parseTargets(opts.personalBridgeTargets ?? env.PERSONAL_BRIDGE_TARGETS);
  const personalBridgeGateway = createPersonalBridgeGateway({
    secret: opts.personalBridgeSecret ?? env.PERSONAL_BRIDGE_SECRET ?? '',
    engine: { process: (u) => getEngine().process(u) },
    debouncer,
    beforeEngine: (chatId, merged) => beforeEngine(chatId, merged),
    onTurnDone,
    bridgeTargets,
    fetchImpl: opts.bridgeFetch ?? fetch,
    runTask: (k, fn) => queue.run(k, fn),
    now,
    log,
  });

  const zaloBotToken = opts.zaloBotToken ?? env.ZALO_BOT_TOKEN ?? '';
  const zaloBotChannel = opts.zaloBotChannel ?? (zaloBotToken ? createZaloBotChannel({
    token: zaloBotToken,
    secret: opts.zaloWebhookSecret ?? env.ZALO_WEBHOOK_SECRET ?? '',
    baseUrl: env.ZALO_API_BASE || undefined,
    fetchImpl: opts.zaloFetch ?? fetch,
  }) : null);

  let mediaMinio = opts.mediaMinio ?? null;
  if (!mediaMinio && env.MINIO_ENDPOINT && env.MINIO_BUCKET && env.MINIO_ACCESS_KEY && env.MINIO_SECRET_KEY) {
    mediaMinio = createMediaArchive({
      endpoint: env.MINIO_ENDPOINT,
      bucket: env.MINIO_BUCKET,
      accessKey: env.MINIO_ACCESS_KEY,
      secretKey: env.MINIO_SECRET_KEY,
      region: env.MINIO_REGION || 'us-east-1',
      fetchImpl: opts.minioFetch ?? fetch,
      now,
      log,
    });
  }

  const multiChannel = createMultiChannel({
    routes: {
      web: webChatChannel,
      zaloOa: async (accountId) => {
        const id = accountId || 'default';
        return getZaloOaChannel(id, await getAccount(id, 'zalo_oa'));
      },
      messenger: async (accountId) => {
        const id = accountId || 'default';
        return getMessengerChannel(id, await getAccount(id, 'fb_page'));
      },
      zaloPersonal: (accountId) => personalBridgeGateway.getDeliverer('zalo_personal', accountId || 'default'),
      fbPersonal: (accountId) => personalBridgeGateway.getDeliverer('fb_personal', accountId || 'default'),
    },
    defaultRoute: zaloBotChannel || webChatChannel,
  });

  return {
    channelAccounts,
    getAccount,
    isExcludedUser,
    getMessengerChannel,
    getZaloOaChannel,
    personalBridgeGateway,
    zaloBotChannel,
    mediaMinio,
    multiChannel,
    close() {
      try { channelAccounts?.close?.(); } catch (e) { log?.warn?.('[omnichannel] close accounts:', redact(e?.message)); }
    },
  };
}
