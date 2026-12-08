// core/personal-bridge-gateway.js — Đầu nối phía Lõi cho Cầu nối Nick Zalo & FB chính chủ (T1402).
// Tuân thủ Điều I (không tự gửi, cấp deliverer cho gate/multi-channel), Điều II (echo -> human tức thì), Điều VI (< 180 dòng, 0 dep ngoài), Điều IX.
import { timingSafeEqual } from 'node:crypto';
import { redact } from './redact.js';
import { cheSdt } from './sdt.js';

const INBOUND_PATH = '/api/personal-bridge/inbound';
const CHAT_ID_RE = /^((?:zalo|fb)_personal):([^:]+):(.+)$/;
const cleanStr = (v) => (v != null && String(v).trim() ? String(v).trim() : null);

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

function getHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const target = name.toLowerCase();
  for (const k of Object.keys(headers)) if (k.toLowerCase() === target) return typeof headers[k] === 'string' ? headers[k] : '';
  return '';
}

function sendJson(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolve) => {
    const chunks = [];
    let [total, tooBig, done] = [0, false, false];
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    req.on('data', (c) => { total += c.length; if (total > maxBytes) { tooBig = true; chunks.length = 0; } else chunks.push(c); });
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

/** Tạo đầu nối inbound/outbound cho Cầu nối Nick cá nhân. */
export function createPersonalBridgeGateway({
  secret = '',
  engine,
  debouncer = null,
  beforeEngine = null,
  onTurnDone = null,
  bridgeTargets = new Map(),
  fetchImpl = fetch,
  runTask = (_k, fn) => fn(),
  maxBodyBytes = 1_000_000,
  now = () => new Date(),
  log = console,
} = {}) {
  const expectedSecret = typeof secret === 'string' ? secret : '';
  const scrubErr = (e) => cheSdt(redact(e?.message || String(e || 'error')));

  async function runTurn(merged, runBefore) {
    try {
      if (runBefore && typeof beforeEngine === 'function') await beforeEngine(merged?.chatId || '', merged);
      await engine.process(merged);
      if (typeof onTurnDone === 'function') await onTurnDone({ chatId: merged?.chatId || '', merged });
    } catch (e) {
      log?.error?.('[personal-bridge-gateway] lỗi xử lý lượt:', scrubErr(e));
    }
  }

  async function handleInbound(req, res) {
    if (!expectedSecret) return sendJson(res, 503, { ok: false, error: 'gateway-not-configured' });
    const m = /^Bearer\s+(.+)$/i.exec(getHeader(req.headers, 'authorization').trim());
    if (!safeEqual(m ? m[1] : '', expectedSecret)) return sendJson(res, 401, { ok: false, error: 'unauthorized' });

    const parsed = await readJsonBody(req, maxBodyBytes);
    if (parsed.error) return sendJson(res, parsed.status, { ok: false, error: parsed.error });
    const b = parsed.data;
    const chatMatch = typeof b.chatId === 'string' ? CHAT_ID_RE.exec(b.chatId.trim()) : null;
    const updateKey = cleanStr(b.updateKey);
    if (!chatMatch || !updateKey) return sendJson(res, 400, { ok: false, error: 'invalid-update' });
    if (typeof engine?.process !== 'function') return sendJson(res, 503, { ok: false, error: 'engine-unavailable' });

    const update = {
      ...b,
      chatId: b.chatId.trim(),
      updateKey,
      channel: cleanStr(b.channel) ?? chatMatch[1],
      chatType: cleanStr(b.chatType) ?? 'PRIVATE',
      receivedAt: cleanStr(b.receivedAt) ?? now().toISOString(),
    };

    if (update.isEcho === true) {
      Promise.resolve().then(() => runTask(update.chatId, () => runTurn(update, false)));
    } else {
      const flushFn = (merged) => runTask(merged?.chatId || update.chatId, () => runTurn(merged, true));
      if (debouncer?.push) debouncer.push(update.chatId, update, flushFn);
      else Promise.resolve().then(() => flushFn(update));
    }
    return sendJson(res, 200, { ok: true, accepted: true, chatId: update.chatId });
  }

  function handler(req, res) {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname !== INBOUND_PATH) return false;
    if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'method-not-allowed' }); return true; }
    void handleInbound(req, res).catch((e) => {
      log?.error?.('[personal-bridge-gateway] lỗi HTTP:', scrubErr(e));
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'gateway-error' });
      else try { res.end(); } catch {}
    });
    return true;
  }

  function resolveTarget(plat, accId) {
    for (const k of [`${plat}:${accId}`, accId, plat, '*', 'default'].filter(Boolean)) {
      const t = bridgeTargets instanceof Map ? bridgeTargets.get(k) : bridgeTargets?.[k];
      if (t) return t;
    }
    return null;
  }

  function getDeliverer(platform, accountId) {
    const plat = cleanStr(platform) ?? 'zalo_personal';
    const accId = cleanStr(accountId) ?? 'default';
    const prefix = `${plat}:${accId}:`;
    return {
      async deliver(threadId, text, opts = {}) {
        const target = resolveTarget(plat, accId);
        if (!target) throw new Error(`personal-bridge-gateway: không tìm thấy target cho ${plat}:${accId}`);
        const rawTid = cleanStr(threadId);
        const tid = rawTid && rawTid.startsWith(prefix) ? rawTid.slice(prefix.length) : rawTid;
        const payload = {
          accountId: accId, platform: plat, threadId: tid, text,
          ...(opts?.idemKey ? { idemKey: opts.idemKey } : {}),
          ...(opts?.userId ? { userId: opts.userId } : {}),
          ...(opts?.phone ? { phone: opts.phone } : {}),
        };
        let out;
        if (typeof target?.deliverOutbound === 'function') {
          out = await target.deliverOutbound(payload);
        } else {
          const baseUrl = typeof target === 'string' ? target : target?.url;
          if (!baseUrl) throw new Error(`personal-bridge-gateway: target không hợp lệ cho ${plat}:${accId}`);
          if (!expectedSecret) throw new Error('personal-bridge-gateway: thiếu secret để gửi tới cầu nối');
          const res = await fetchImpl(`${String(baseUrl).replace(/\/+$/, '')}/api/bridge/deliver`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${expectedSecret}` },
            body: JSON.stringify(payload),
          });
          if (!res.ok) throw new Error(`personal-bridge-gateway: cầu nối trả HTTP ${res.status}`);
          out = await res.json().catch(() => ({ ok: true }));
        }
        if (out && out.sent === false) {
          throw Object.assign(new Error(`personal-bridge-gateway: ${out.reason || 'blocked'}`), { reason: out.reason, result: out });
        }
        return out;
      },
    };
  }

  return { handler, getDeliverer };
}
