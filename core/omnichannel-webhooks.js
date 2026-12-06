// core/omnichannel-webhooks.js — Bộ nhận webhook đa tài khoản cho Messenger Fanpage & Zalo OA (T1401).
// Tuân thủ Điều I (0 gửi tin), Điều II (echo nhân viên chuyển human tức thì), Điều VI (< 250 dòng, 0 dep ngoài), Điều IX (redact log).
import { convIdOf } from './conv.js';
import { isGroup } from './mention.js';
import { redact } from './redact.js';

const ROUTE_RE = /^\/webhook\/(messenger|zalo-oa)\/([^/]+)$/;

const sendJson = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

function safeDecode(raw) {
  try {
    const val = decodeURIComponent(raw).trim();
    return val || null;
  } catch { return null; }
}

function readRawBody(req, maxBytes) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    let tooBig = false;
    let settled = false;
    const done = (val) => { if (!settled) { settled = true; resolve(val); } };
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) { tooBig = true; chunks.length = 0; return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooBig) return done({ status: 413, error: 'payload-too-large' });
      const rawBody = Buffer.concat(chunks);
      done({ rawBody, body: rawBody.toString('utf8') });
    });
    req.on('error', () => done({ status: 400, error: 'invalid-body' }));
  });
}

function extractUpdates(channel, payload, isMulti) {
  try {
    if (isMulti && typeof channel.parseAll === 'function') {
      const list = channel.parseAll(payload);
      return Array.isArray(list) ? list : [];
    }
    if (typeof channel.parse === 'function') {
      const one = channel.parse(payload);
      return one ? [one] : [];
    }
    if (typeof channel.parseAll === 'function') {
      const list = channel.parseAll(payload);
      return Array.isArray(list) ? list : [];
    }
  } catch { return []; }
  return [];
}

/** Tạo HTTP webhook handler đa tài khoản cho Messenger Fanpage và Zalo OA. */
export function createOmnichannelWebhooks({
  getAccount,
  isExcludedUser,
  getMessengerChannel,
  getZaloOaChannel,
  engine,
  debouncer = null,
  mediaMinio = null,
  beforeEngine = null,
  onTurnDone = null,
  handoff = null,
  runTask = (_k, fn) => fn(),
  maxBodyBytes = 1_000_000,
  now = () => new Date(),
  log = console,
} = {}) {
  const hasGetAccount = typeof getAccount === 'function';

  async function resolveAccountAndChannel(platform, accountId) {
    const acc = hasGetAccount ? await getAccount(accountId, { includeSecrets: true }) : null;
    if (hasGetAccount && !acc) return { acc: null, ch: null, missingAccount: true };
    const getter = platform === 'messenger' ? getMessengerChannel : getZaloOaChannel;
    const ch = typeof getter === 'function' ? await getter(accountId, acc) : null;
    return { acc, ch, missingAccount: false };
  }

  async function processSingleUpdate({ platform, accountId, acc, rawUpdate }) {
    if (!rawUpdate || !rawUpdate.chatId) return;
    const rawChatId = String(rawUpdate.chatId);
    const rawUserId = rawUpdate.userId != null ? String(rawUpdate.userId) : rawChatId;
    if (typeof isExcludedUser === 'function' && await isExcludedUser(accountId, { userId: rawUserId })) return;

    const prefix = platform === 'messenger' ? 'fb' : 'oa';
    const channelName = rawUpdate.channel || (platform === 'messenger' ? 'messenger' : 'zalo-oa');
    const tag = `${prefix}:${accountId}:`;
    const prefixedChatId = rawChatId.startsWith(tag) ? rawChatId : `${tag}${rawChatId}`;
    const u = { ...rawUpdate, chatId: prefixedChatId, channel: channelName, accountId };
    const convId = u.convId || convIdOf({
      chatId: u.chatId, userId: u.userId, isGroup: isGroup(u), chatType: u.chatType, channel: u.channel,
    });

    if (u.isEcho === true) {
      await runTask(convId, async () => {
        await engine.process(u);
        if (typeof onTurnDone === 'function') await onTurnDone({ chatId: u.chatId, merged: u, state: handoff?.stateOf?.(u.chatId) ?? 'human' });
      });
      return;
    }

    if (u.photoUrl && typeof mediaMinio?.ingestFromUrl === 'function') {
      try {
        const archived = await mediaMinio.ingestFromUrl(u.photoUrl, {
          accountId, channel: u.channel, chatId: u.chatId, convId, at: now().toISOString(),
        });
        if (archived?.ok) u.mediaArchive = archived;
      } catch (e) {
        log.warn?.('[omnichannel-webhooks] mediaMinio lỗi:', redact(e?.message));
      }
    }

    const flushFn = (merged) => Promise.resolve()
      .then(() => runTask(convId, async () => {
        const targetId = merged?.chatId ?? u.chatId;
        if (typeof beforeEngine === 'function') await beforeEngine(targetId, merged, acc);
        await engine.process(merged);
        if (typeof onTurnDone === 'function') await onTurnDone({ chatId: targetId, merged, state: handoff?.stateOf?.(targetId) });
      }))
      .catch((e) => log.error?.('[omnichannel-webhooks] xử lý lượt lỗi:', redact(e?.message)));

    if (typeof debouncer?.push === 'function') debouncer.push(convId, u, flushFn);
    else await flushFn(u);
  }

  async function handleMessengerChallenge(req, res, accountId) {
    const { acc, ch, missingAccount } = await resolveAccountAndChannel('messenger', accountId);
    if (missingAccount || !ch) return sendJson(res, 404, { ok: false, error: 'account-not-found' });
    if (acc && acc.enabled === false) return sendJson(res, 403, { ok: false, error: 'account-disabled' });
    const check = typeof ch.verifyChallenge === 'function'
      ? ch.verifyChallenge({ url: req.url, headers: req.headers })
      : { ok: false };
    if (check?.ok) {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(String(check.challenge ?? ''));
      return;
    }
    sendJson(res, 403, { ok: false, error: 'challenge-failed' });
  }

  async function handlePost(req, res, platform, accountId) {
    const bodyResult = await readRawBody(req, maxBodyBytes);
    if (bodyResult.error) return sendJson(res, bodyResult.status, { ok: false, error: bodyResult.error });

    const { rawBody, body } = bodyResult;
    req.rawBody = rawBody;
    req.body = body;

    const { acc, ch, missingAccount } = await resolveAccountAndChannel(platform, accountId);
    if (missingAccount) return sendJson(res, 404, { ok: false, error: 'account-not-found' });
    if (!ch) {
      if (acc && acc.enabled === false) return sendJson(res, 200, { ok: true, skipped: 'account-disabled' });
      return sendJson(res, 404, { ok: false, error: 'channel-not-found' });
    }

    const verified = typeof ch.verifyWebhook === 'function'
      ? ch.verifyWebhook({ headers: req.headers, body, rawBody })
      : false;
    if (!verified) return sendJson(res, 403, { ok: false, error: 'invalid-signature' });

    let payload;
    try { payload = JSON.parse(body || '{}'); }
    catch { return sendJson(res, 400, { ok: false, error: 'invalid-json' }); }

    if (acc && acc.enabled === false) return sendJson(res, 200, { ok: true, skipped: 'account-disabled' });

    const updates = extractUpdates(ch, payload, platform === 'messenger');
    sendJson(res, 200, { ok: true });

    for (const rawUpdate of updates) {
      Promise.resolve()
        .then(() => processSingleUpdate({ platform, accountId, acc, rawUpdate }))
        .catch((e) => log.error?.('[omnichannel-webhooks] xử lý webhook lỗi:', redact(e?.message)));
    }
  }

  function dispatchAsync(res, fn) {
    const onErr = (e) => {
      log.error?.('[omnichannel-webhooks] lỗi không lường được:', redact(e?.message));
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'internal-error' });
      else try { res.end(); } catch { /* bỏ qua */ }
    };
    try {
      const p = fn();
      if (p && typeof p.then === 'function') p.catch(onErr);
    } catch (e) { onErr(e); }
  }

  function handler(req, res) {
    const pathName = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    const m = ROUTE_RE.exec(pathName);
    if (!m) return false;
    const [, platform, rawId] = m;
    const accountId = safeDecode(rawId);
    if (!accountId) { sendJson(res, 400, { ok: false, error: 'invalid-account-id' }); return true; }
    if (platform === 'messenger' && req.method === 'GET') {
      dispatchAsync(res, () => handleMessengerChallenge(req, res, accountId));
      return true;
    }
    if (req.method === 'POST') {
      dispatchAsync(res, () => handlePost(req, res, platform, accountId));
      return true;
    }
    sendJson(res, 405, { ok: false, error: 'method-not-allowed' });
    return true;
  }

  handler.handler = handler;
  return handler;
}
