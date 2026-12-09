// services/omnichannel/server.js — Máy chủ hợp nhất Đa Mặt Trận OZ (WebChat + Zalo Bot/OA + Messenger + Nick CN + Bàn Lễ Tân /ban-le-tan).
// Tuân thủ Điều I (chỉ core/gate.js gọi gửi), Điều VI (< 300 dòng, 0 dep ngoài), Điều IX (che SĐT & bí mật).
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openStore } from '../../core/store.js';
import { createGate } from '../../core/gate.js';
import { createHandoff } from '../../core/handoff.js';
import { createEngine } from '../../core/engine.js';
import { createQueue } from '../../core/queue.js';
import { loadPacks, createRegistry } from '../../core/registry.js';
import { createMcpClient, MCP_PROTOCOL_2026 } from '../../core/mcp.js';
import { createDebouncer } from '../../core/debounce.js';
import { createIdentityStitch } from '../../core/identity-stitch.js';
import { createMemorySummary } from '../../core/memory-summary.js';
import { createErpReceptionHandler } from '../../core/erp-reception.js';
import { createWebchatGateway } from '../../core/webchat-gateway.js';
import { createOmnichannelWebhooks } from '../../core/omnichannel-webhooks.js';
import { createWebhookHandler, runZaloTurn } from '../../core/webhook.js';
import { createOps } from '../../core/ops.js';
import { createBackup } from '../../core/backup.js';
import { formatWebchatText } from '../../core/receptionist-brain.js';
import { isMetaCommentMarkerOnly, stripMetaCommentMarkers } from '../../core/hermes-cskh-playbook.js';
import { createChannel as createWebChatChannel } from '../../channels/web-chat.js';
import { createCskhPack } from '../../packs/cskh/index.js';
import { createVision } from '../../packs/hs/vision.js';
import { createBrain } from '../../packs/hs/brain.js';
import { createEditor } from '../../packs/hs/editor.js';
import { createLlm2 } from '../../packs/hs/llm2.js';
import { createWebchatNeuralWiring } from '../webchat-demo/neural-wiring.js';
import { buildOmnichannelAdapters } from './channels-setup.js';
import { loadSharedConfig } from '../../core/config.js';
import { redact } from '../../core/redact.js';
import { cheSdt } from '../../core/sdt.js';
import { DEFAULT_WEBCHAT_ORIGINS, canReadMetrics, resolveWebchatSecret } from '../../core/webchat-security.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const WIDGET_FILE = join(ROOT, 'public', 'webchat', 'widget.js');
const LANDING_FILE = join(ROOT, 'public', 'webchat', 'landing.html');
const RECEPTION_HTML_FILE = join(ROOT, 'public', 'reception', 'index.html');
const RECEPTION_JS_FILE = join(ROOT, 'public', 'reception', 'app.js');

/** Khởi tạo máy chủ hợp nhất Đa Mặt Trận OZ. */
export async function createOmnichannelApp(opts = {}) {
  const env = opts.env ?? process.env;
  const dataDir = opts.dataDir ?? (env.DATA_DIR || './data');
  const dbFile = env.DB_FILE || (dataDir !== ':memory:' && existsSync(join(dataDir, 'bot.db')) && !existsSync(join(dataDir, 'omnichannel.db')) ? 'bot.db' : 'omnichannel.db');
  const dbPath = opts.dbPath ?? (dataDir === ':memory:' ? ':memory:' : join(dataDir, dbFile));
  const stitchPath = dbPath === ':memory:' ? ':memory:' : join(dataDir, 'omnichannel-stitch.db');
  const mediaDir = opts.mediaDir ?? (dataDir === ':memory:' ? join('/tmp', 'oz-omni-media') : join(dataDir, 'omnichannel-media'));
  if (dataDir !== ':memory:') mkdirSync(dataDir, { recursive: true });
  mkdirSync(mediaDir, { recursive: true });

  const now = opts.now ?? (() => new Date());
  const log = opts.log ?? console;
  const sharedCfg = loadSharedConfig(env);
  const voiceReplies = opts.voiceReplies ?? (String(env.VOICE_REPLIES ?? '').trim() ? sharedCfg.voiceReplies : 'off');
  const capVoiceDay = opts.capVoiceDay ?? (voiceReplies === 'off' ? 0 : sharedCfg.capVoiceDay);
  const config = {
    ...sharedCfg,
    mode: String(opts.zaloMode ?? env.ZALO_MODE ?? 'webhook').trim().toLowerCase(),
    staffChatId: opts.staffChatId ?? sharedCfg.staffChatId, staffUsers: opts.staffUsers ?? sharedCfg.staffUsers,
    botNames: [...new Set(['Lễ tân OZ', 'OZ Bot', 'Bé Quyên', ...sharedCfg.botNames])],
    webhookPath: env.ZALO_WEBHOOK_PATH || '/webhook/zalo',
    capChatDay: opts.capChatDay ?? 200, capGroupDay: 500, capAllDay: opts.capAllDay ?? 5000, capVoiceDay, voiceReplies,
    dataDir: dataDir === ':memory:' ? '/tmp' : dataDir, rateLimitPerMin: 30, dangTraSauMs: 1500, cauTamSauMs: 60_000,
    ...(opts.companyPhones ? { companyPhones: opts.companyPhones } : {}),
    ...(opts.bannedPatterns ? { bannedPatterns: opts.bannedPatterns } : {}),
  };
  const store = openStore(dbPath);
  const identityStitch = createIdentityStitch({ dbPath: stitchPath, store, companyPhones: config.companyPhones, now });
  const memorySummary = createMemorySummary({ maxRecentTurns: opts.summaryThreshold ?? 4, companyPhones: config.companyPhones });
  const debouncer = createDebouncer({ windowMs: opts.debounceMs ?? Number(env.OMNICHANNEL_DEBOUNCE_MS || env.WEBCHAT_DEBOUNCE_MS || 1500) });
  const queue = createQueue();
  const erpLeads = [];
  const adminToken = opts.adminToken ?? (env.STAFF_ADMIN_TOKEN || env.WEBCHAT_ADMIN_TOKEN || randomBytes(24).toString('hex'));
  const pendingStaffChats = new Set();
  let gateway = null;
  let reception = null;
  let engine = null;

  const webChatChannel = createWebChatChannel({
    secret: opts.webchatSecret ?? env.WEBCHAT_SECRET ?? 'omni-webchat-secret',
    onDeliver(entry) {
      gateway?.notifyDeliver?.(entry, pendingStaffChats.has(entry.chatId) ? 'nhan-vien' : null);
      reception?.publishEvent?.({ type: 'bot-reply', convId: entry.chatId, text: cheSdt(redact(entry.text), { allowPhones: config.companyPhones }), at: entry.at });
    },
  });

  const mcp = opts.mcp ?? (env.OZ_MCP_TOKEN ? createMcpClient({ url: env.OZ_MCP_URL || 'https://mcp.uythacnhapkhau.com/mcp', token: env.OZ_MCP_TOKEN, protocolVersion: env.OZ_MCP_PROTOCOL || MCP_PROTOCOL_2026 }) : {
    async listTools() { return []; },
    async callTool() { return { ok: false, error: 'mcp-not-configured' }; },
  });
  const geminiKey = opts.geminiKey !== undefined ? opts.geminiKey : (env.GEMINI_API_KEY || '');
  const duPhong = opts.duPhong ?? createLlm2({ baseUrl: env.LLM2_BASE_URL || '', apiKey: env.LLM2_API_KEY || '', model: env.LLM2_MODEL || '', timeoutMs: Number(env.LLM2_TIMEOUT_MS) || undefined, log });
  const uuTien = opts.uuTien ?? (/^llm2$/i.test((env.LLM_CHINH || '').trim()) && duPhong ? 'llm2' : 'gemini');
  const brainDecisions = new Map();
  let handoff;

  const neural = createWebchatNeuralWiring({
    store, identityStitch, handoff: { stateOf: (id) => handoff?.stateOf(id) ?? 'bot', toHuman: (id, by, r, o) => handoff?.toHuman?.(id, by, r, o) },
    mcp, geminiKey, env, opts: { ...opts, duPhong, uuTien, attributionDbPath: opts.attributionDbPath ?? (dbPath === ':memory:' ? ':memory:' : join(dataDir, 'omnichannel-attr.db')), longTermDbPath: opts.longTermDbPath ?? env.LONG_TERM_DB_PATH ?? (dbPath === ':memory:' ? ':memory:' : join(dataDir, 'long-term-memory.db')) }, config, now, log, brainDecisions, erpLeads, demoPanel: Boolean(opts.demoPanel),
  });

  const observeInbound = async (chatId, merged, acc = null) => {
    if (merged?.isCommentMarker || (!merged?.photoUrl && !merged?.voiceUrl && isMetaCommentMarkerOnly(merged?.text))) return;
    const cleanText = typeof merged?.text === 'string' ? stripMetaCommentMarkers(merged.text) : (merged?.text || '');
    try {
      identityStitch.observeTurn({
        convId: chatId,
        channel: merged?.channel || 'zalo-bot',
        displayName: merged?.userName || null,
        text: `${cleanText || ''} ${merged?.caption || ''}`.trim(),
        labels: acc?.persona?.labels || [],
      });
    } catch (e) { log?.warn?.('[omnichannel] observeTurn:', redact(e?.message)); }
    await neural.beforeEngine(chatId, merged, acc);
  };

  const adapters = buildOmnichannelAdapters({
    env, opts, dataDir, webChatChannel, getEngine: () => engine, debouncer, beforeEngine: observeInbound, onTurnDone: neural.onTurnDone, queue, now, log,
  });
  if (adapters.zaloBotChannel?.getMe && (opts.fetchZaloMe ?? (!opts.zaloBotChannel && !opts.zaloFetch))) {
    try {
      const me = await adapters.zaloBotChannel.getMe();
      for (const n of [me?.display_name, me?.account_name, me?.name]) if (n && !config.botNames.includes(n)) config.botNames.push(n);
    } catch (e) { log?.warn?.('[omnichannel] getMe:', redact(e?.message)); }
  }
  const gate = createGate({
    store, channel: adapters.multiChannel, now,
    rules: { capChatDay: config.capChatDay, capGroupDay: config.capGroupDay, capAllDay: config.capAllDay, bannedPatterns: config.bannedPatterns, capVoiceDay: config.capVoiceDay, similarity: 0.92, directReplyMs: 600_000, quietHours: opts.quietHours ?? false },
    onTicket: (convId, reason) => handoff?.open?.(convId, reason).catch(() => {}),
    log: (...a) => log.error?.('[omni-gate]', redact(a.join(' '))),
  });
  handoff = createHandoff({ store, gate, config, now, log: (...a) => log.error?.('[omni-handoff]', redact(a.join(' '))) });

  const cskhPack = createCskhPack({
    enabled: true, erpLeadClient: neural.erpLeadClient, brainDecisions, agentLoop: neural.agentLoop, freightAdapter: neural.freightAdapter, neuralContext: neural.neuralContext, companyPhones: config.companyPhones, hotline: config.hotline,
  });
  neural.setCskhPack(cskhPack);
  const packs = (await loadPacks(join(ROOT, 'packs'))).filter((p) => p.id !== 'cskh').concat([cskhPack]);
  let server;
  const getLocalPort = () => server?.address?.()?.port || config.port || env.PORT || 3000;
  engine = createEngine({
    config, store, channel: adapters.multiChannel, mcp,
    vision: geminiKey ? createVision({ apiKey: geminiKey, model: env.GEMINI_MODEL || 'gemini-flash-latest', localMediaDir: mediaDir, publicBaseUrl: opts.publicBaseUrl ?? env.PUBLIC_BASE_URL ?? '', getLocalPort }) : null,
    brain: (geminiKey || duPhong) ? createBrain({ apiKey: geminiKey, model: env.GEMINI_BRAIN_MODEL || undefined, duPhong, uuTien }) : null,
    editor: (geminiKey || duPhong) ? createEditor({ apiKey: geminiKey, model: env.GEMINI_EDITOR_MODEL || undefined, duPhong, uuTien }) : null,
    registry: createRegistry(packs), gate, handoff, now, log, runTask: (k, fn) => queue.run(k, fn),
  });
  neural.setEngine(engine);
  if (dataDir !== ':memory:') { gate.recover(); engine.jobs.recover(); engine.recover().catch((e) => log.error?.('[omnichannel] recover:', redact(e?.message))); }

  const sessionSecret = resolveWebchatSecret({ dataDir, env, opts, fallback: `wc-${adminToken}` });
  const requireVisitorToken = opts.requireVisitorToken ?? !/^(0|false|no)$/i.test(env.WEBCHAT_REQUIRE_TOKEN || '1');
  gateway = createWebchatGateway({
    webChatChannel, engine, store, handoff, debouncer, identityStitch, memorySummary, mediaDir,
    runTask: (k, fn) => queue.run(k, fn),
    allowedOrigins: opts.allowedOrigins ?? (env.WEBCHAT_ALLOWED_ORIGINS || DEFAULT_WEBCHAT_ORIGINS),
    sessionSecret, requireVisitorToken,
    exposeProfile: Boolean(opts.demoPanel),
    companyPhones: config.companyPhones,
    ...(opts.maxPerMin !== undefined ? { maxPerMin: opts.maxPerMin } : {}),
    ...(opts.maxIpPerMin !== undefined ? { maxIpPerMin: opts.maxIpPerMin } : {}),
    publicBaseUrl: opts.publicBaseUrl ?? (env.PUBLIC_BASE_URL || ''),
    attributionStore: neural.attributionStore, onAttribution: neural.syncAttribution, onTurnDone: neural.onTurnDone,
    formatText: (s, cid) => formatWebchatText(s, { honorific: neural.honorificOf?.(cid) }),
    beforeEngine: neural.beforeEngine,
    now, log,
  });
  const omnichannelWebhooks = createOmnichannelWebhooks({
    getAccount: adapters.getAccount,
    isExcludedUser: adapters.isExcludedUser,
    getMessengerChannel: adapters.getMessengerChannel,
    getZaloOaChannel: adapters.getZaloOaChannel,
    engine, debouncer, mediaMinio: adapters.mediaMinio, beforeEngine: observeInbound, onTurnDone: neural.onTurnDone, handoff,
    runTask: (k, fn) => queue.run(k, fn), now, log,
  });
  reception = createErpReceptionHandler({ adminToken, store, handoff, gate, identityStitch, attributionStore: neural.attributionStore, companyPhones: config.companyPhones, now, log });
  const ops = createOps({ store, gate, config, mcp, channel: adapters.zaloBotChannel || adapters.multiChannel, startedAt: now(), version: env.APP_VERSION || env.SOURCE_COMMIT || '', now, log });
  const backup = createBackup({ store, dataDir: config.dataDir, now, log });
  const zaloWebhook = adapters.zaloBotChannel ? createWebhookHandler({
    config, channel: adapters.zaloBotChannel, engine, store,
    health: () => ops.health(), metrics: (since) => ops.metrics(since), runTask: (k, fn) => queue.run(k, fn),
    beforeEngine: observeInbound, onTurnDone: neural.onTurnDone, khachApi: neural.khachApi, identityStitch, attributionStore: neural.attributionStore, longTermMemory: neural.longTermMemory, onErase: neural.onErase, now, log,
  }) : null;

  const widgetJs = existsSync(WIDGET_FILE) ? readFileSync(WIDGET_FILE, 'utf8') : '';
  const landingHtml = existsSync(LANDING_FILE) ? readFileSync(LANDING_FILE, 'utf8').replaceAll('{{WEBCHAT_ORIGIN}}', '') : '';
  const receptionHtml = existsSync(RECEPTION_HTML_FILE) ? readFileSync(RECEPTION_HTML_FILE, 'utf8') : '';
  const receptionJs = existsSync(RECEPTION_JS_FILE) ? readFileSync(RECEPTION_JS_FILE, 'utf8') : '';

  server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathName = url.pathname;
    if (req.method === 'GET' && pathName === '/health') {
      void ops.health().then((h) => {
        res.writeHead(h.ok === false ? 503 : 200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ...h, service: 'oz-omnichannel-hub', receptionConsole: '/ban-le-tan', channels: ['web-chat', 'zalo-bot', 'zalo-oa', 'messenger', 'zalo_personal', 'fb_personal'] }));
      }).catch(() => { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: false })); });
      return;
    }
    if (req.method === 'GET' && pathName === '/metrics') {
      if (!canReadMetrics(req, opts.metricsToken ?? config.metricsToken ?? '')) {
        res.writeHead(401, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'unauthorized' })); return;
      }
      const rawSince = (url.searchParams.get('since') ?? '').trim();
      if (rawSince && Number.isNaN(Date.parse(rawSince))) { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'invalid-since' })); return; }
      const since = rawSince ? new Date(Date.parse(rawSince)).toISOString() : undefined;
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(ops.metrics(since))); return;
    }
    if (req.method === 'GET' && (pathName === '/' || pathName === '/webchat' || pathName === '/chat')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(landingHtml);
      return;
    }
    if (req.method === 'GET' && (pathName === '/ban-le-tan' || pathName === '/ban-le-tan/' || pathName === '/reception')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(receptionHtml);
      return;
    }
    if (req.method === 'GET' && (pathName === '/ban-le-tan/app.js' || pathName === '/reception/app.js')) {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(receptionJs);
      return;
    }
    if (req.method === 'GET' && pathName === '/webchat/widget.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' });
      res.end(widgetJs);
      return;
    }
    if (neural.aiLiveBridge.handler(req, res)) return;
    if (gateway.handler(req, res)) return;
    if (omnichannelWebhooks(req, res)) return;
    if (adapters.personalBridgeGateway.handler(req, res)) return;
    if (neural.khachOutboxWebhook(req, res)) return;
    if (pathName.startsWith('/api/staff/')) {
      const mStaff = /^\/api\/staff\/convs\/([^/]+)\/(state|reply)$/.exec(pathName);
      if (req.method === 'POST' && mStaff) {
        let convId = '';
        try { convId = decodeURIComponent(mStaff[1]); } catch {}
        if (convId && mStaff[2] === 'reply') pendingStaffChats.add(convId);
        res.on('finish', () => { pendingStaffChats.delete(convId); gateway?.notifyState?.(convId); });
      }
      reception(req, res);
      return;
    }
    if (zaloWebhook) return zaloWebhook(req, res);
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'not-found' }));
  });

  const timer = setInterval(() => {
    engine.drain().catch(() => {});
    ops.digest().catch(() => {});
    if (dataDir !== ':memory:') backup.run().catch(() => {});
  }, 4000);
  timer.unref?.();

  async function close() {
    clearInterval(timer);
    debouncer.flushAll();
    gateway.closeStreams();
    reception.closeStreams();
    await new Promise((r) => server.close(r));
    neural.close();
    adapters.close();
    identityStitch.close();
    store.close();
  }

  const processZaloTurn = async (raw) => {
    const parsed = raw?.chatId ? raw : adapters.zaloBotChannel?.parse?.(raw);
    const u = parsed ? { ...parsed, channel: parsed.channel || 'zalo-bot' } : null;
    if (!u?.chatId) return { skipped: 'invalid-update' }; if (u.updateKey && store.inbox.get(u.updateKey)) return { skipped: 'duplicate', turnId: u.updateKey };
    return runZaloTurn({ u, config, engine, beforeEngine: observeInbound, onTurnDone: neural.onTurnDone, runTask: (k, fn) => queue.run(k, fn), log });
  };
  return { server, close, store, handoff, identityStitch, erpLeads, adminToken, engine, adapters, gate, voiceConfig: { voiceReplies: config.voiceReplies, capVoiceDay: config.capVoiceDay }, processZaloTurn };
}

if (import.meta.filename && process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const port = Number(process.env.PORT || 3000), app = await createOmnichannelApp();
  app.server.listen(port, '0.0.0.0', async () => {
    console.log(`[omnichannel] listening on ${port}`);
    if (/^polling$/i.test(process.env.ZALO_MODE || '') && process.env.ZALO_BOT_TOKEN) {
      const { batDauPolling } = await import('../../channels/zalo-polling.js');
      const g = await batDauPolling({ token: process.env.ZALO_BOT_TOKEN, baseUrl: process.env.ZALO_API_BASE || undefined, engine: { process: app.processZaloTurn }, env: process.env });
      if (!g.ok) process.exit(1);
    }
  });
}
