// services/personal-bridge/server.js — Dịch vụ HTTP độc lập bọc cầu nối Nick Zalo & FB chính chủ (T1402).
// Tái sử dụng nguyên vẹn createPersonalBridge (./index.js); 0 .sendText/.sendVoice, 0 dependency ngoài, < 240 dòng, Điều IX.
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';
import { createPersonalBridge } from './index.js';
import { redact } from '../../core/redact.js';
import { cheSdt } from '../../core/sdt.js';

const cleanStr = (v) => (v != null && String(v).trim() ? String(v).trim() : null);

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

function getHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const target = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === target) return typeof headers[k] === 'string' ? headers[k] : '';
  }
  return '';
}

function sendJson(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolveBody) => {
    const chunks = [];
    let total = 0;
    let tooBig = false;
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolveBody(v); } };
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) { tooBig = true; chunks.length = 0; return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooBig) return finish({ status: 413, error: 'payload-too-large' });
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return finish({ status: 400, error: 'invalid-json' });
      try {
        const data = JSON.parse(raw);
        finish(!data || typeof data !== 'object' || Array.isArray(data) ? { status: 400, error: 'invalid-body' } : { data });
      } catch { finish({ status: 400, error: 'invalid-json' }); }
    });
    req.on('error', () => finish({ status: 400, error: 'invalid-body' }));
  });
}

function lookupUrl(mapOrObj, plat, accId) {
  if (!mapOrObj) return null;
  for (const k of [`${plat}:${accId}`, accId, plat, '*', 'default']) {
    const val = mapOrObj instanceof Map ? mapOrObj.get(k) : mapOrObj[k];
    if (cleanStr(val)) return cleanStr(val);
  }
  return null;
}

/** Khởi tạo HTTP server độc lập quản lý nhiều tài khoản cầu nối cá nhân. */
export function createPersonalBridgeServer(opts = {}) {
  const expectedSecret = typeof opts.secret === 'string' ? opts.secret : '';
  const coreInboundUrl = cleanStr(opts.coreInboundUrl) ?? '';
  const fetchImpl = opts.fetchImpl ?? fetch;
  const maxBodyBytes = Number.isFinite(opts.maxBodyBytes) && opts.maxBodyBytes > 0 ? opts.maxBodyBytes : 1_000_000;
  const outboxLimit = Math.max(1, Number.isFinite(opts.outboxLimit) ? Math.floor(opts.outboxLimit) : 200);
  const log = opts.log ?? console;
  const scrub = (e) => cheSdt(redact(e?.message || String(e || 'error')));

  const bridges = new Map();
  const meta = new Map();
  const outboxes = new Map();
  let outboxSeq = 0;

  async function forwardViaHttp(update) {
    if (!coreInboundUrl) throw new Error('personal-bridge-server: thiếu coreInboundUrl');
    const res = await fetchImpl(coreInboundUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${expectedSecret}` },
      body: JSON.stringify(update),
    });
    if (!res.ok) throw new Error(`personal-bridge-server: core inbound HTTP ${res.status}`);
    return res.json().catch(() => ({ ok: true }));
  }

  function makeSender(key, plat, accId, pushUrl) {
    return async ({ threadId, text, idemKey }) => {
      if (pushUrl) {
        const res = await fetchImpl(pushUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${expectedSecret}` },
          body: JSON.stringify({ accountId: accId, platform: plat, threadId, text, idemKey: idemKey ?? null }),
        });
        if (!res.ok) throw Object.assign(new Error(`driver push HTTP ${res.status}`), { driverPushFailed: true });
        const body = await res.json().catch(() => ({}));
        return { messageId: cleanStr(body?.messageId) ?? `drv_${++outboxSeq}` };
      }
      const q = outboxes.get(key);
      const id = `ob_${++outboxSeq}`;
      while (q.length >= outboxLimit) q.shift();
      q.push({ id, messageId: id, accountId: accId, platform: plat, threadId, text, idemKey: idemKey ?? null, createdAt: new Date().toISOString() });
      return { messageId: id };
    };
  }

  for (const acc of opts.accounts ?? []) {
    if (!acc || typeof acc !== 'object') continue;
    const plat = cleanStr(acc.platform) ?? 'zalo_personal';
    const accId = cleanStr(acc.accountId) ?? 'default';
    const key = `${plat}:${accId}`;
    const pushUrl = cleanStr(acc.driverPushUrl) ?? lookupUrl(opts.driverPushUrls, plat, accId);
    outboxes.set(key, []);
    meta.set(key, { accountId: accId, platform: plat });
    bridges.set(key, createPersonalBridge({
      minDelayMs: opts.minDelayMs, maxDelayMs: opts.maxDelayMs,
      maxPerMinute: opts.maxPerMinute, maxPerHour: opts.maxPerHour,
      onRateLimited: opts.onRateLimited, now: opts.now, random: opts.random, wait: opts.wait,
      ...acc,
      accountId: accId,
      platform: plat,
      forwardToCore: acc.forwardToCore ?? opts.forwardToCore ?? forwardViaHttp,
      sendViaSession: acc.sendViaSession ?? opts.sendViaSession ?? makeSender(key, plat, accId, pushUrl),
    }));
  }

  function resolveBridge(platform, accountId) {
    const plat = cleanStr(platform) ?? 'zalo_personal';
    const accId = cleanStr(accountId) ?? (bridges.has(`${plat}:default`) ? 'default' : null);
    if (!accId) return { status: 400, error: 'missing-account-id' };
    const key = `${plat}:${accId}`;
    const bridge = bridges.get(key);
    if (!bridge) return { status: 404, error: 'account-not-found' };
    return { key, platform: plat, accountId: accId, bridge };
  }

  async function handleApi(req, res, url) {
    if (!expectedSecret) return sendJson(res, 503, { ok: false, error: 'bridge-not-configured' });
    const auth = getHeader(req.headers, 'authorization').trim();
    const m = /^Bearer\s+(.+)$/i.exec(auth);
    if (!safeEqual(m ? m[1] : '', expectedSecret)) return sendJson(res, 401, { ok: false, error: 'unauthorized' });

    const path = url.pathname;
    if (req.method === 'GET' && path === '/api/bridge/stats') {
      if (url.searchParams.has('accountId')) {
        const r = resolveBridge(url.searchParams.get('platform'), url.searchParams.get('accountId'));
        if (r.error) return sendJson(res, r.status, { ok: false, error: r.error });
        return sendJson(res, 200, { ok: true, accounts: [r.bridge.stats()] });
      }
      return sendJson(res, 200, { ok: true, accounts: [...bridges.values()].map((br) => br.stats()) });
    }
    if (req.method === 'GET' && path === '/api/bridge/outbox/pull') {
      const r = resolveBridge(url.searchParams.get('platform'), url.searchParams.get('accountId'));
      if (r.error) return sendJson(res, r.status, { ok: false, error: r.error });
      const rawLim = Number(url.searchParams.get('limit') || 20);
      const take = Number.isFinite(rawLim) && rawLim > 0 ? Math.min(100, Math.floor(rawLim)) : 20;
      const items = (outboxes.get(r.key) || []).slice(0, take).map((it) => ({ ...it }));
      return sendJson(res, 200, { ok: true, accountId: r.accountId, platform: r.platform, items });
    }
    if (req.method !== 'POST') return sendJson(res, 404, { ok: false, error: 'not-found' });

    const parsed = await readJsonBody(req, maxBodyBytes);
    if (parsed.error) return sendJson(res, parsed.status, { ok: false, error: parsed.error });
    const b = parsed.data;
    const r = resolveBridge(b.platform, b.accountId);
    if (r.error) return sendJson(res, r.status, { ok: false, error: r.error });

    if (path === '/api/bridge/session-event') {
      const out = await r.bridge.handleSessionEvent(b);
      const cleanUpdate = out.update ? { ...out.update, raw: undefined } : undefined;
      return sendJson(res, 200, { ok: true, ...out, ...(cleanUpdate ? { update: cleanUpdate } : {}) });
    }
    if (path === '/api/bridge/deliver') {
      const out = await r.bridge.deliverOutbound({
        threadId: b.threadId, text: b.text, idemKey: b.idemKey, userId: b.userId, phone: b.phone,
      });
      return sendJson(res, 200, { ok: true, ...out });
    }
    if (path === '/api/bridge/release') {
      if (!cleanStr(b.threadId)) return sendJson(res, 400, { ok: false, error: 'missing-thread' });
      return sendJson(res, 200, { ok: true, ...r.bridge.releaseRoom(b.threadId) });
    }
    if (path === '/api/bridge/outbox/ack') {
      const ackSet = new Set();
      if (Array.isArray(b.ids)) for (const id of b.ids) if (cleanStr(id)) ackSet.add(cleanStr(id));
      for (const one of [b.id, b.messageId]) if (cleanStr(one)) ackSet.add(cleanStr(one));
      if (ackSet.size === 0) return sendJson(res, 400, { ok: false, error: 'missing-ack-id' });
      const q = outboxes.get(r.key) || [];
      const kept = q.filter((it) => !ackSet.has(it.id) && !ackSet.has(it.messageId));
      outboxes.set(r.key, kept);
      return sendJson(res, 200, { ok: true, accountId: r.accountId, platform: r.platform, ackedCount: q.length - kept.length, remaining: kept.length });
    }
    return sendJson(res, 404, { ok: false, error: 'not-found' });
  }

  function handler(req, res) {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, { ok: true, accounts: [...meta.values()] });
    }
    if (url.pathname.startsWith('/api/bridge/')) {
      void handleApi(req, res, url).catch((e) => {
        log?.error?.('[personal-bridge-server] lỗi API:', scrub(e));
        if (!res.headersSent) sendJson(res, e?.driverPushFailed ? 502 : 500, { ok: false, error: e?.driverPushFailed ? 'driver-push-failed' : 'bridge-error' });
        else try { res.end(); } catch {}
      });
      return;
    }
    sendJson(res, 404, { ok: false, error: 'not-found' });
  }

  const server = http.createServer(handler);
  const close = () => new Promise((done) => (server.listening ? server.close(() => done()) : done()));
  return { server, handler, close, bridges, getBridge: (p, a) => bridges.get(`${p}:${a}`), stats: () => [...bridges.values()].map((br) => br.stats()) };
}

if (import.meta.filename && process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const port = Number(process.env.BRIDGE_PORT || process.env.PORT || 3100);
  const accounts = process.env.BRIDGE_ACCOUNTS_JSON ? JSON.parse(process.env.BRIDGE_ACCOUNTS_JSON) : [];
  const driverPushUrls = process.env.BRIDGE_DRIVER_PUSH_URLS_JSON ? JSON.parse(process.env.BRIDGE_DRIVER_PUSH_URLS_JSON) : undefined;
  const app = createPersonalBridgeServer({
    accounts,
    coreInboundUrl: process.env.CORE_INBOUND_URL || '',
    driverPushUrls,
    secret: process.env.PERSONAL_BRIDGE_SECRET || '',
  });
  app.server.listen(port, '0.0.0.0', () => { console.log(`[personal-bridge] listening on ${port}`); });
}
