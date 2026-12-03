// services/webchat-demo/server.js — Máy chủ Livesite thử nghiệm Website Chatbot + Bàn Lễ Tân (T1209, Spec 012).
// Tự chứa hoàn toàn, nối core/webchat-gateway + channels/web-chat + core/debounce + core/identity-stitch + packs/cskh + packs/hs.
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openStore } from '../../core/store.js';
import { createGate } from '../../core/gate.js';
import { createHandoff } from '../../core/handoff.js';
import { createEngine } from '../../core/engine.js';
import { createQueue } from '../../core/queue.js';
import { loadPacks, createRegistry } from '../../core/registry.js';
import { createMcpClient } from '../../core/mcp.js';
import { createDebouncer } from '../../core/debounce.js';
import { createIdentityStitch } from '../../core/identity-stitch.js';
import { createMemorySummary } from '../../core/memory-summary.js';
import { createErpReceptionHandler } from '../../core/erp-reception.js';
import { createWebchatGateway } from '../../core/webchat-gateway.js';
import { createReceptionistBrain, formatWebchatText, VERIFIED_OZ_EVIDENCE } from '../../core/receptionist-brain.js';
import { createChannel as createWebChatChannel } from '../../channels/web-chat.js';
import { createCskhPack } from '../../packs/cskh/index.js';
import { createVision } from '../../packs/hs/vision.js';
import { createBrain } from '../../packs/hs/brain.js';
import { createEditor } from '../../packs/hs/editor.js';
import { redact } from '../../core/redact.js';
import { cheSdt } from '../../core/sdt.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const WIDGET_FILE = join(ROOT, 'public', 'webchat', 'widget.js');
const DEMO_HTML_FILE = join(ROOT, 'public', 'webchat', 'demo.html');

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
  const dataDir = opts.dataDir ?? (env.DATA_DIR || './data');
  const dbPath = opts.dbPath ?? (dataDir === ':memory:' ? ':memory:' : join(dataDir, 'webchat-demo.db'));
  const stitchPath = dbPath === ':memory:' ? ':memory:' : join(dataDir, 'webchat-stitch.db');
  const mediaDir = opts.mediaDir ?? (dataDir === ':memory:' ? join('/tmp', 'oz-wc-media') : join(dataDir, 'webchat-media'));
  if (dataDir !== ':memory:') mkdirSync(dataDir, { recursive: true });
  mkdirSync(mediaDir, { recursive: true });

  const now = opts.now ?? (() => new Date());
  const log = opts.log ?? console;
  const store = openStore(dbPath);
  const identityStitch = createIdentityStitch({ dbPath: stitchPath, store, now });
  const memorySummary = createMemorySummary({ maxRecentTurns: opts.summaryThreshold ?? 4 });
  const debouncer = createDebouncer({ windowMs: opts.debounceMs ?? Number(env.WEBCHAT_DEBOUNCE_MS || 1200) });
  const queue = createQueue();
  const erpLeads = [];

  const adminToken = opts.adminToken ?? (env.WEBCHAT_ADMIN_TOKEN || randomBytes(24).toString('hex'));
  const demoPanel = opts.demoPanel ?? !/^(0|false|no)$/i.test(env.DEMO_PANEL || '1');
  let gateway = null;
  let reception = null;
  const pendingStaffChats = new Set();

  const webChatChannel = createWebChatChannel({
    secret: env.WEBCHAT_SECRET || 'demo-webchat-secret',
    onDeliver(entry) {
      gateway?.notifyDeliver?.(entry, pendingStaffChats.has(entry.chatId) ? 'nhan-vien' : null);
      reception?.publishEvent?.({ type: 'bot-reply', convId: entry.chatId, text: cheSdt(redact(entry.text)), at: entry.at });
    },
  });

  const config = {
    staffChatId: env.STAFF_CHAT_ID || '',
    staffUsers: new Set(),
    botNames: ['Lễ tân OZ', 'OZ Bot'],
    hotline: env.HOTLINE || '0972 433 318',
    capChatDay: opts.capChatDay ?? 200,
    capGroupDay: 500,
    capAllDay: opts.capAllDay ?? 5000,
    capVoiceDay: 0,
    voiceReplies: 'off',
    dataDir,
    bannedPatterns: [],
    humanIdleMs: 7_200_000,
    sessionTtlMs: 7_200_000,
    rateLimitPerMin: 30,
    dangTraSauMs: 1500,
    cauTamSauMs: 60_000,
  };

  let handoff;
  const gate = createGate({
    store,
    channel: webChatChannel,
    now,
    rules: { capChatDay: config.capChatDay, capGroupDay: config.capGroupDay, capAllDay: config.capAllDay, similarity: 0.92, directReplyMs: 600_000, quietHours: opts.quietHours ?? false },
    onTicket: (convId, reason) => handoff?.open?.(convId, reason).catch(() => {}),
    log: (...a) => log.error?.('[demo-gate]', ...a),
  });
  handoff = createHandoff({ store, gate, config, now, log: (...a) => log.error?.('[demo-handoff]', ...a) });

  const mcp = opts.mcp ?? (env.OZ_MCP_TOKEN ? createMcpClient({ url: env.OZ_MCP_URL || 'https://mcp.uythacnhapkhau.com/mcp', token: env.OZ_MCP_TOKEN }) : createDemoMcpFallback());
  const erpLeadClient = {
    async createDraftOrder(payload) {
      const sanitized = {
        ...payload,
        phone: payload.phone ? cheSdt(String(payload.phone)) : null,
        hasPhone: Boolean(payload.phone),
        receivedAt: now().toISOString(),
      };
      erpLeads.unshift(sanitized);
      if (erpLeads.length > 30) erpLeads.length = 30;
      return { ok: true, mode: 'demo-captured', externalId: payload.externalId };
    },
  };

  const brainDecisions = new Map();
  const basePacks = await loadPacks(join(ROOT, 'packs'));
  const packs = basePacks.filter((p) => p.id !== 'cskh').concat([
    createCskhPack({ enabled: true, erpLeadClient, brainDecisions }),
  ]);
  const registry = createRegistry(packs);
  const geminiKey = opts.geminiKey !== undefined ? opts.geminiKey : (env.GEMINI_API_KEY || '');
  const receptionBrain = createReceptionistBrain({ apiKey: geminiKey, fetchImpl: opts.brainFetch, log });
  const engine = createEngine({
    config,
    store,
    channel: webChatChannel,
    mcp,
    vision: geminiKey ? createVision({ apiKey: geminiKey, model: env.GEMINI_MODEL || 'gemini-flash-latest' }) : null,
    brain: geminiKey ? createBrain({ apiKey: geminiKey, model: env.GEMINI_BRAIN_MODEL || undefined }) : null,
    editor: geminiKey ? createEditor({ apiKey: geminiKey, model: env.GEMINI_EDITOR_MODEL || undefined }) : null,
    registry,
    gate,
    handoff,
    now,
    log,
    runTask: (k, fn) => queue.run(k, fn),
  });

  gateway = createWebchatGateway({
    webChatChannel,
    engine,
    store,
    handoff,
    debouncer,
    identityStitch,
    memorySummary,
    mediaDir,
    runTask: (k, fn) => queue.run(k, fn),
    formatText: (s) => formatWebchatText(s),
    async beforeEngine(chatId, merged) {
      if (merged.isEcho || handoff.stateOf(chatId) !== 'bot') return;
      const sess = store.sessions.get(chatId, config.sessionTtlMs, now().toISOString());
      const recentMessages = store.messages.recent(chatId, 8);
      const summary = identityStitch.getProfileByConv(chatId)?.summary || '';
      const dec = await receptionBrain.decide({
        text: merged.text || merged.caption || '',
        hasPhoto: Boolean(merged.photoUrl),
        recentMessages,
        hsSession: {
          hasOpenQuestion: Boolean(sess?.choBoSung || sess?.hoiLai || sess?.choXacNhanAnh || sess?.hoSo?.choTraLoi || (sess?.hoSo?.moTa && sess?.banDayDuPhanLoai)),
          lastHs: sess?.last?.maHs || null,
        },
        summary,
      });
      if (brainDecisions.size > 500) brainDecisions.clear();
      brainDecisions.set(merged.updateKey, {
        ...dec,
        evidence: [VERIFIED_OZ_EVIDENCE, ...recentMessages.filter((m) => m.speaker === 'bot').map((m) => m.text)],
      });
    },
    now,
    log,
  });
  reception = createErpReceptionHandler({ adminToken, store, handoff, gate, identityStitch, now, log });

  const widgetJs = readFileSync(WIDGET_FILE, 'utf8');
  const demoHtml = readFileSync(DEMO_HTML_FILE, 'utf8');

  const server = http.createServer((req, res) => {
    const pathName = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    if (req.method === 'GET' && pathName === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, service: 'oz-webchat-demo', liveMcp: Boolean(env.OZ_MCP_TOKEN && !opts.mcp) }));
      return;
    }
    if (req.method === 'GET' && (pathName === '/' || pathName === '/demo')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(demoHtml);
      return;
    }
    if (req.method === 'GET' && pathName === '/webchat/widget.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' });
      res.end(widgetJs);
      return;
    }
    if (gateway.handler(req, res)) return;
    if (demoPanel && req.method === 'GET' && pathName === '/demo-api/leads') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, items: erpLeads }));
      return;
    }
    if (demoPanel && pathName.startsWith('/demo-api/staff/')) {
      req.url = req.url.replace(/^\/demo-api\/staff/, '/api/staff');
      req.headers.authorization = `Bearer ${adminToken}`;
      const mStaff = /^\/api\/staff\/convs\/([^/]+)\/(state|reply)$/.exec(req.url.split('?')[0]);
      if (req.method === 'POST' && mStaff) {
        let convId = '';
        try { convId = decodeURIComponent(mStaff[1]); } catch {}
        if (convId && mStaff[2] === 'reply') pendingStaffChats.add(convId);
        res.on('finish', () => { pendingStaffChats.delete(convId); gateway?.notifyState?.(convId); });
      }
      reception(req, res);
      return;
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
    identityStitch.close();
    store.close();
  }

  return { server, close, store, handoff, identityStitch, erpLeads, adminToken };
}

if (import.meta.filename && process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const port = Number(process.env.PORT || 3000);
  const app = await createWebchatDemoApp();
  app.server.listen(port, '0.0.0.0', () => {
    console.log(`[webchat-demo] listening on ${port}`);
  });
}
