// core/ai-live-bridge.js — Đầu nối HTTP POST /api/brain/ai-live-v1 (hợp đồng ai-live-v1, T1303).
import { timingSafeEqual } from 'node:crypto';
import { chuanHoaCauDoc } from './giong-noi.js';
import { redact, findLeak } from './redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from './sdt.js';

const ROUTE_PATH = '/api/brain/ai-live-v1';
const CHANNELS = new Set(['live', 'web-1-1']);
const SAFE_TEXT = 'Dạ thông tin đang được bảo mật, em chuyển chuyên viên OZ hỗ trợ trực tiếp anh chị nhé.';

function sendJson(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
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

function readJsonBody(req, maxBytes) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    let tooBig = false;
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) { tooBig = true; chunks.length = 0; return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooBig) return done({ status: 413, error: 'payload-too-large' });
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return done({ status: 400, error: 'invalid-json' });
      try {
        const data = JSON.parse(raw);
        done(!data || typeof data !== 'object' || Array.isArray(data) ? { status: 400, error: 'invalid-body' } : { data });
      } catch { done({ status: 400, error: 'invalid-json' }); }
    });
    req.on('error', () => done({ status: 400, error: 'invalid-body' }));
  });
}

function sanitizeValue(val, companyPhones) {
  if (typeof val === 'string') {
    const masked = cheSdt(redact(val), { allowPhones: companyPhones });
    return findLeak(masked) ? '***' : masked;
  }
  if (Array.isArray(val)) return val.map((v) => sanitizeValue(v, companyPhones));
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) out[k] = sanitizeValue(v, companyPhones);
    return out;
  }
  return val;
}

/** Tạo bộ xử lý HTTP cho hợp đồng ai-live-v1 (POST /api/brain/ai-live-v1). */
export function createAiLiveBridge({
  apiKey = '',
  allowDemoNoAuth = false,
  maxPerMin = 40,
  maxBodyBytes = 65536,
  onAsk,
  companyPhones = DEFAULT_COMPANY_PHONES,
  now = () => new Date(),
  log = console,
} = {}) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  const rateHits = new Map();

  function isRateLimited(phienKey) {
    const t = now().getTime();
    const list = (rateHits.get(phienKey) || []).filter((ts) => t - ts < 60_000);
    list.push(t);
    rateHits.set(phienKey, list);
    if (rateHits.size > 2000) {
      for (const [k, arr] of rateHits) if (!arr.some((ts) => t - ts < 60_000)) rateHits.delete(k);
    }
    return list.length > maxPerMin;
  }

  async function handlePost(req, res) {
    if (!key && !allowDemoNoAuth) return sendJson(res, 503, { ok: false, error: 'bridge-disabled' });
    if (key) {
      const auth = getHeader(req.headers, 'authorization').trim();
      const m = /^Bearer\s+(.+)$/i.exec(auth);
      if (!safeEqual(m ? m[1] : '', key)) return sendJson(res, 401, { ok: false, error: 'unauthorized' });
    }

    const parsed = await readJsonBody(req, maxBodyBytes);
    if (parsed.error) return sendJson(res, parsed.status, { ok: false, error: parsed.error });
    const b = parsed.data;
    if (b.hopDong !== undefined && b.hopDong !== 'ai-live-v1') {
      return sendJson(res, 400, { ok: false, error: 'invalid-contract' });
    }
    const kenh = b.kenh ?? 'live';
    if (!CHANNELS.has(kenh)) return sendJson(res, 400, { ok: false, error: 'invalid-channel' });
    const cauHoi = typeof b.cauHoi === 'string' ? b.cauHoi.trim().slice(0, 4000) : '';
    if (!cauHoi) return sendJson(res, 400, { ok: false, error: 'missing-question' });

    const phienKey = typeof b.phienKey === 'string' && b.phienKey.trim() ? b.phienKey.trim().slice(0, 120) : 'anon';
    if (isRateLimited(phienKey)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    if (typeof onAsk !== 'function') return sendJson(res, 503, { ok: false, error: 'brain-unavailable' });

    const lichSuPhien = Array.isArray(b.lichSuPhien) ? b.lichSuPhien.slice(-20) : [];
    const raw = await onAsk({ hopDong: 'ai-live-v1', kenh, cauHoi, phienKey, lichSuPhien });
    const rawDisplay = typeof raw === 'string' ? raw : (raw?.vanBanHienThi ?? raw?.text ?? raw?.reply ?? '');
    const rawSpeech = typeof raw === 'object' && raw?.loiNoi != null ? raw.loiNoi : rawDisplay;

    const maskedDisplay = cheSdt(redact(String(rawDisplay ?? '')), { allowPhones: companyPhones }).trim();
    const displayLeaked = Boolean(findLeak(maskedDisplay));
    const vanBanHienThi = !maskedDisplay || displayLeaked ? SAFE_TEXT : maskedDisplay;

    const maskedSpeech = cheSdt(redact(String(rawSpeech ?? '')), { allowPhones: companyPhones }).trim();
    const speechSrc = displayLeaked || findLeak(maskedSpeech) || !maskedSpeech ? vanBanHienThi : maskedSpeech;
    let loiNoi = cheSdt(redact(chuanHoaCauDoc(speechSrc)), { allowPhones: companyPhones }).trim();
    if (!loiNoi || findLeak(loiNoi)) loiNoi = chuanHoaCauDoc(SAFE_TEXT);

    const congCu = Array.isArray(raw?.congCu) ? raw.congCu.map((v) => sanitizeValue(v, companyPhones)) : [];
    const bangChungCongCu = Array.isArray(raw?.bangChungCongCu)
      ? raw.bangChungCongCu.map((v) => sanitizeValue(v, companyPhones))
      : (raw?.bangChungCongCu != null ? [sanitizeValue(raw.bangChungCongCu, companyPhones)] : []);

    return sendJson(res, 200, {
      ok: true,
      hopDong: 'ai-live-v1',
      loiNoi,
      vanBanHienThi,
      loai: typeof raw?.loai === 'string' && raw.loai ? raw.loai : 'tra-loi',
      congCu,
      bangChungCongCu,
      state: typeof raw?.state === 'string' && raw.state ? raw.state : 'bot',
      chuyenNguoi: Boolean(raw?.chuyenNguoi),
    });
  }

  function handler(req, res) {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname !== ROUTE_PATH) return false;
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'method-not-allowed' });
      return true;
    }
    void handlePost(req, res).catch((e) => {
      log?.error?.('[ai-live-bridge] lỗi:', redact(e?.message));
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'bridge-error' });
      else try { res.end(); } catch {}
    });
    return true;
  }

  return { handler };
}
