// services/webchat-demo/server.js — Máy chủ Livesite thử nghiệm Website Chatbot + Bàn Lễ Tân (T1209, Spec 012).
// Tự chứa hoàn toàn, nối core/webchat-gateway + channels/web-chat + core/debounce + core/identity-stitch + packs/cskh + packs/hs.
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
import { formatWebchatText } from '../../core/receptionist-brain.js';
import { DEFAULT_WEBCHAT_ORIGINS, canReadMetrics, resolveWebchatSecret } from '../../core/webchat-security.js';
import { createWebchatNeuralWiring } from './neural-wiring.js';
import { buildOmnichannelAdapters } from '../omnichannel/channels-setup.js';
import { createChannel as createWebChatChannel } from '../../channels/web-chat.js';
import { createCskhPack } from '../../packs/cskh/index.js';
import { createVision } from '../../packs/hs/vision.js';
import { createBrain } from '../../packs/hs/brain.js';
import { createEditor } from '../../packs/hs/editor.js';
import { createLlm2 } from '../../packs/hs/llm2.js';
import { loadSharedConfig } from '../../core/config.js';
import { redact } from '../../core/redact.js';
import { cheSdt } from '../../core/sdt.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const WIDGET_FILE = join(ROOT, 'public', 'webchat', 'widget.js');
const LANDING_FILE = join(ROOT, 'public', 'webchat', 'landing.html');
const DEMO_HTML_FILE = join(ROOT, 'public', 'webchat', 'demo.html');
const RECEPTION_HTML_FILE = join(ROOT, 'public', 'reception', 'index.html');
const RECEPTION_JS_FILE = join(ROOT, 'public', 'reception', 'app.js');

function createDemoMcpFallback() {
  return {
    async listTools() { return [{ name: 'phan_loai_hs' }, { name: 'tra_thue' }]; },
    async callTool(name, args = {}) {
      if (name === 'tra_thue') return { ok: true, maHs: args.maHs || '85094000', mfn: '25%', acfta: '0%', vat: '8%', nguon: 'Bản thử nghiệm offline' };
      return { ok: true, maLuot: 'DEMO-8509', maHs: '85094000', tenHang: args.tenHang || 'Máy xay sinh tố', thue: { nk: '25%', acfta: '0%', vat: '8%' }, moTaKhaiBao: 'Máy xay sinh tố dùng trong gia đình, vỏ nhựa, công suất 350W, 220V' };
    },
  };
}

/** Dựng ứng dụng HTTP thử nghiệm WebChat Livesite (tách khỏi port bind để test HTTP port 0 sạch). */
export async function createWebchatDemoApp(opts = {}) {
  const env = opts.env ?? process.env;
  const appVersion = String(env.APP_VERSION ?? '').trim() || String(env.SOURCE_COMMIT ?? '').trim();
  const dataDir = opts.dataDir ?? (env.DATA_DIR || './data');
  const dbPath = opts.dbPath ?? (dataDir === ':memory:' ? ':memory:' : join(dataDir, 'webchat-demo.db'));
  const stitchPath = dbPath === ':memory:' ? ':memory:' : join(dataDir, 'webchat-stitch.db');
  const mediaDir = opts.mediaDir ?? (dataDir === ':memory:' ? join('/tmp', 'oz-wc-media') : join(dataDir, 'webchat-media'));
  if (dataDir !== ':memory:') mkdirSync(dataDir, { recursive: true });
  mkdirSync(mediaDir, { recursive: true });

  const now = opts.now ?? (() => new Date());
  const log = opts.log ?? console;
  const sharedCfg = loadSharedConfig(env);
  const voiceReplies = opts.voiceReplies ?? (String(env.VOICE_REPLIES ?? '').trim() ? sharedCfg.voiceReplies : 'off');
  const capVoiceDay = opts.capVoiceDay ?? (voiceReplies === 'off' ? 0 : sharedCfg.capVoiceDay);
  const config = {
    ...sharedCfg,
    staffUsers: opts.staffUsers ?? sharedCfg.staffUsers,
    botNames: ['Lễ tân OZ', 'OZ Bot'],
    capChatDay: opts.capChatDay ?? 200,
    capGroupDay: 500,
    capAllDay: opts.capAllDay ?? 5000,
    capVoiceDay,
    voiceReplies,
    dataDir: dataDir === ':memory:' ? '/tmp' : dataDir,
    rateLimitPerMin: 30,
    dangTraSauMs: 1500,
    cauTamSauMs: 60_000,
    ...(opts.companyPhones ? { companyPhones: opts.companyPhones } : {}),
    ...(opts.bannedPatterns ? { bannedPatterns: opts.bannedPatterns } : {}),
  };
  const store = openStore(dbPath);
  const identityStitch = createIdentityStitch({ dbPath: stitchPath, store, companyPhones: config.companyPhones, now });
  const memorySummary = createMemorySummary({ maxRecentTurns: opts.summaryThreshold ?? 4, companyPhones: config.companyPhones });
  const debouncer = createDebouncer({ windowMs: opts.debounceMs ?? Number(env.WEBCHAT_DEBOUNCE_MS || 1200) });
  const queue = createQueue();
  const erpLeads = [];

  const adminToken = opts.adminToken ?? (env.WEBCHAT_ADMIN_TOKEN || randomBytes(24).toString('hex'));
  const prodNoDemo = env.NODE_ENV === 'production' && !/^(1|true|yes)$/i.test(env.ALLOW_DEMO_IN_PROD || '');
  const demoPanel = opts.demoPanel ?? (prodNoDemo ? false : /^(1|true|yes)$/i.test(env.DEMO_PANEL || '0'));
  const sessionSecret = resolveWebchatSecret({ dataDir, env, opts, fallback: `wc-${adminToken}` });
  const requireVisitorToken = opts.requireVisitorToken ?? !/^(0|false|no)$/i.test(env.WEBCHAT_REQUIRE_TOKEN || '1');
  let gateway = null;
  let reception = null;
  let engine = null;
  const pendingStaffChats = new Set();

  const webChatChannel = createWebChatChannel({
    secret: env.WEBCHAT_SECRET || 'demo-webchat-secret',
    onDeliver(entry) {
      gateway?.notifyDeliver?.(entry, pendingStaffChats.has(entry.chatId) ? 'nhan-vien' : null);
      reception?.publishEvent?.({ type: 'bot-reply', convId: entry.chatId, text: cheSdt(redact(entry.text), { allowPhones: config.companyPhones }), at: entry.at });
    },
  });

  const mcp = opts.mcp ?? (env.OZ_MCP_TOKEN ? createMcpClient({ url: env.OZ_MCP_URL || 'https://mcp.uythacnhapkhau.com/mcp', token: env.OZ_MCP_TOKEN, protocolVersion: env.OZ_MCP_PROTOCOL || MCP_PROTOCOL_2026 }) : createDemoMcpFallback());
  const geminiKey = opts.geminiKey !== undefined ? opts.geminiKey : (env.GEMINI_API_KEY || '');
  const duPhong = opts.duPhong ?? createLlm2({ baseUrl: env.LLM2_BASE_URL || '', apiKey: env.LLM2_API_KEY || '', model: env.LLM2_MODEL || '', timeoutMs: Number(env.LLM2_TIMEOUT_MS) || undefined, log });
  const uuTien = opts.uuTien ?? (/^llm2$/i.test((env.LLM_CHINH || '').trim()) && duPhong ? 'llm2' : 'gemini');
  const brainDecisions = new Map();
  let handoff;
  const neural = createWebchatNeuralWiring({
    store, identityStitch, handoff: { stateOf: (id) => handoff?.stateOf(id) ?? 'bot', toHuman: (id, by, r, o) => handoff?.toHuman?.(id, by, r, o) }, mcp, geminiKey, env, opts: { ...opts, duPhong, uuTien, attributionDbPath: opts.attributionDbPath ?? (dbPath === ':memory:' ? ':memory:' : join(dataDir, 'webchat-attr.db')), longTermDbPath: opts.longTermDbPath ?? env.LONG_TERM_DB_PATH ?? (dbPath === ':memory:' ? ':memory:' : join(dataDir, 'webchat-ltm.db')) }, config, now, log, brainDecisions, erpLeads, demoPanel,
  });
  const adapters = buildOmnichannelAdapters({
    env, opts: { ...opts, zaloBotToken: opts.zaloBotToken ?? '' }, dataDir, webChatChannel,
    getEngine: () => engine, debouncer, beforeEngine: neural.beforeEngine, onTurnDone: neural.onTurnDone, queue, now, log,
  });

  const gate = createGate({
    store,
    channel: adapters.multiChannel,
    now,
    rules: {
      capChatDay: config.capChatDay, capGroupDay: config.capGroupDay, capAllDay: config.capAllDay, bannedPatterns: config.bannedPatterns,
      capVoiceDay: config.capVoiceDay,
      similarity: 0.92, directReplyMs: 600_000, quietHours: opts.quietHours ?? false,
    },
    onTicket: (convId, reason) => handoff?.open?.(convId, reason).catch(() => {}),
    log: (...a) => log.error?.('[demo-gate]', ...a),
  });
  handoff = createHandoff({ store, gate, config, now, log: (...a) => log.error?.('[demo-handoff]', ...a) });

  const cskhPack = createCskhPack({
    enabled: true, erpLeadClient: neural.erpLeadClient, brainDecisions, agentLoop: neural.agentLoop,
    freightAdapter: neural.freightAdapter, neuralContext: neural.neuralContext, companyPhones: config.companyPhones, hotline: config.hotline,
  });
  neural.setCskhPack(cskhPack);

  const basePacks = await loadPacks(join(ROOT, 'packs'));
  const registry = createRegistry(basePacks.filter((p) => p.id !== 'cskh').concat([cskhPack]));
  let server;
  const getLocalPort = () => server?.address?.()?.port || config.port || env.PORT || 3000;
  engine = createEngine({
    config, store, channel: adapters.multiChannel, mcp,
    vision: geminiKey ? createVision({ apiKey: geminiKey, model: env.GEMINI_MODEL || 'gemini-flash-latest', localMediaDir: mediaDir, publicBaseUrl: opts.publicBaseUrl ?? env.PUBLIC_BASE_URL ?? '', getLocalPort }) : null,
    brain: (geminiKey || duPhong) ? createBrain({ apiKey: geminiKey, model: env.GEMINI_BRAIN_MODEL || undefined, duPhong, uuTien }) : null,
    editor: (geminiKey || duPhong) ? createEditor({ apiKey: geminiKey, model: env.GEMINI_EDITOR_MODEL || undefined, duPhong, uuTien }) : null,
    registry, gate, handoff, now, log, runTask: (k, fn) => queue.run(k, fn),
  });
  neural.setEngine(engine);

  gateway = createWebchatGateway({
    webChatChannel, engine, store, handoff, debouncer, identityStitch, memorySummary, mediaDir,
    runTask: (k, fn) => queue.run(k, fn),
    allowedOrigins: opts.allowedOrigins ?? (env.WEBCHAT_ALLOWED_ORIGINS || DEFAULT_WEBCHAT_ORIGINS),
    sessionSecret, requireVisitorToken, exposeProfile: demoPanel, companyPhones: config.companyPhones,
    ...(opts.maxPerMin !== undefined ? { maxPerMin: opts.maxPerMin } : {}),
    ...(opts.maxIpPerMin !== undefined ? { maxIpPerMin: opts.maxIpPerMin } : {}),
    publicBaseUrl: opts.publicBaseUrl ?? (env.PUBLIC_BASE_URL || ''),
    attributionStore: neural.attributionStore, onAttribution: neural.syncAttribution, onTurnDone: neural.onTurnDone,
    formatText: (s, cid) => formatWebchatText(s, { honorific: neural.honorificOf?.(cid) }), beforeEngine: neural.beforeEngine, now, log,
  });
  const omnichannelWebhooks = createOmnichannelWebhooks({
    getAccount: adapters.getAccount, isExcludedUser: adapters.isExcludedUser,
    getMessengerChannel: adapters.getMessengerChannel, getZaloOaChannel: adapters.getZaloOaChannel,
    engine, debouncer, mediaMinio: adapters.mediaMinio, beforeEngine: neural.beforeEngine, onTurnDone: neural.onTurnDone,
    runTask: (k, fn) => queue.run(k, fn), now, log,
  });
  reception = createErpReceptionHandler({ adminToken, store, handoff, gate, identityStitch, attributionStore: neural.attributionStore, companyPhones: config.companyPhones, now, log });

  const widgetJs = readFileSync(WIDGET_FILE, 'utf8');
  const landingHtml = existsSync(LANDING_FILE) ? readFileSync(LANDING_FILE, 'utf8').replaceAll('{{WEBCHAT_ORIGIN}}', '') : '';
  const rawDemoHtml = readFileSync(DEMO_HTML_FILE, 'utf8');
  const homeHtml = demoPanel ? rawDemoHtml.replace('<html ', '<html data-demo="1" ') : (landingHtml || rawDemoHtml);
  const rawReceptionHtml = existsSync(RECEPTION_HTML_FILE) ? readFileSync(RECEPTION_HTML_FILE, 'utf8') : '';
  const receptionHtml = demoPanel ? rawReceptionHtml.replace('<html ', '<html data-demo="1" ') : rawReceptionHtml;
  const receptionJs = existsSync(RECEPTION_JS_FILE) ? readFileSync(RECEPTION_JS_FILE, 'utf8') : '';

  server = http.createServer((req, res) => {
    let pathName = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    if (req.method === 'GET' && pathName === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, service: 'oz-webchat-demo', liveMcp: Boolean(env.OZ_MCP_TOKEN && !opts.mcp), ...(appVersion ? { version: appVersion } : {}) }));
      return;
    }
    if (req.method === 'GET' && pathName === '/metrics') {
      if (!canReadMetrics(req, opts.metricsToken ?? config.metricsToken ?? '')) {
        res.writeHead(401, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'unauthorized' })); return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, service: 'oz-webchat-demo' })); return;
    }
    if (req.method === 'GET' && (pathName === '/' || pathName === '/demo' || pathName === '/webchat' || pathName === '/chat')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(homeHtml);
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
    if (demoPanel && req.method === 'GET' && pathName === '/demo-api/neural-status') {
      void neural.getNeuralStatus().then((s) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(s));
      });
      return;
    }
    if (demoPanel && req.method === 'GET' && pathName === '/demo-api/leads') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, items: erpLeads }));
      return;
    }
    if (demoPanel && pathName.startsWith('/demo-api/staff/')) {
      req.url = req.url.replace(/^\/demo-api\/staff/, '/api/staff');
      pathName = pathName.replace(/^\/demo-api\/staff/, '/api/staff');
      req.headers.authorization = `Bearer ${adminToken}`;
    }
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
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'not-found' }));
  });

  const timer = setInterval(() => { engine.drain().catch(() => {}); }, 4000);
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

  return { server, close, store, handoff, identityStitch, erpLeads, adminToken, engine, gate, voiceConfig: { voiceReplies: config.voiceReplies, capVoiceDay: config.capVoiceDay } };
}

if (import.meta.filename && process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const port = Number(process.env.PORT || 3000);
  const app = await createWebchatDemoApp();
  app.server.listen(port, '0.0.0.0', () => {
    console.log(`[webchat-demo] listening on ${port}`);
  });
}
