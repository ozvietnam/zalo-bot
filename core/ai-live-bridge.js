// core/ai-live-bridge.js — Đầu nối HTTP POST /api/brain/ai-live-v1 (JSON) & /api/brain/ai-live-v2 (NDJSON 2 pha, T1303 + Spec 063).
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { chuanHoaCauDoc } from './giong-noi.js';
import { redact, findLeak } from './redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from './sdt.js';
import { buildReflexFrame } from './quyen-wit.js';
import { compressLiveSpeech, extractLiveScreenCard, toAsciiXungHo } from './ai-live-v2-helper.js';

const ROUTE_V1 = '/api/brain/ai-live-v1';
const ROUTE_V2 = '/api/brain/ai-live-v2';
const CHANNELS = new Set(['live', 'web-1-1']);
const SAFE_TEXT = 'Dạ thông tin đang được bảo mật, em chuyển chuyên viên OZ hỗ trợ trực tiếp anh chị nhé.';
const taoTurnId = () => `luot-${Array.from(randomBytes(10), (x) => String.fromCharCode(97 + (x % 26))).join('')}`;

function sendJson(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a), y = Buffer.from(b);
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
    let total = 0, tooBig = false, settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    req.on('data', (c) => { total += c.length; if (total > maxBytes) { tooBig = true; chunks.length = 0; return; } chunks.push(c); });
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

/** Tạo bộ xử lý HTTP cho hợp đồng ai-live-v1 (JSON) & ai-live-v2 (NDJSON 2 pha). */
export function createAiLiveBridge({
  apiKey = '',
  allowDemoNoAuth = false,
  enableV2 = process.env.ZALO_BOT_AI_LIVE_V2 !== '0',
  maxPerMin = 40,
  maxBodyBytes = 65536,
  onAsk,
  onReflex = null,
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
    if (rateHits.size > 2000) for (const [k, arr] of rateHits) if (!arr.some((ts) => t - ts < 60_000)) rateHits.delete(k);
    return list.length > maxPerMin;
  }

  function finalizeDisplayAndSpeech(raw, isLive) {
    const rawDisplay = typeof raw === 'string' ? raw : (raw?.vanBanHienThi ?? raw?.text ?? raw?.reply ?? '');
    const rawSpeech = typeof raw === 'object' && raw?.loiNoi != null ? raw.loiNoi : rawDisplay;
    const maskedDisplay = cheSdt(redact(String(rawDisplay ?? '')), { allowPhones: companyPhones }).trim();
    const displayLeaked = Boolean(findLeak(maskedDisplay));
    const vanBanHienThi = !maskedDisplay || displayLeaked ? SAFE_TEXT : maskedDisplay;
    const maskedSpeech = cheSdt(redact(String(rawSpeech ?? '')), { allowPhones: companyPhones }).trim();
    const speechSrc = displayLeaked || findLeak(maskedSpeech) || !maskedSpeech ? vanBanHienThi : maskedSpeech;
    let loiNoi = isLive
      ? compressLiveSpeech(speechSrc, { maxWords: 45, companyPhones })
      : cheSdt(redact(chuanHoaCauDoc(speechSrc)), { allowPhones: companyPhones }).trim();
    if (!loiNoi || findLeak(loiNoi)) loiNoi = chuanHoaCauDoc(SAFE_TEXT);
    return { vanBanHienThi, loiNoi };
  }

  async function handlePost(req, res, isV2) {
    if (isV2 && !enableV2) return sendJson(res, 503, { ok: false, error: 'v2-disabled' });
    if (!key && !allowDemoNoAuth) return sendJson(res, 503, { ok: false, error: 'bridge-disabled' });
    if (key) {
      const m = /^Bearer\s+(.+)$/i.exec(getHeader(req.headers, 'authorization').trim());
      if (!safeEqual(m ? m[1] : '', key)) return sendJson(res, 401, { ok: false, error: 'unauthorized' });
    }
    const parsed = await readJsonBody(req, maxBodyBytes);
    if (parsed.error) return sendJson(res, parsed.status, { ok: false, error: parsed.error });
    const b = parsed.data;
    const expectedContract = isV2 ? 'ai-live-v2' : 'ai-live-v1';
    if (b.hopDong !== undefined && b.hopDong !== expectedContract) return sendJson(res, 400, { ok: false, error: 'invalid-contract' });
    const kenh = b.kenh ?? 'live';
    if (!CHANNELS.has(kenh)) return sendJson(res, 400, { ok: false, error: 'invalid-channel' });
    const cauHoi = typeof b.cauHoi === 'string' ? b.cauHoi.trim().slice(0, 4000) : '';
    if (!cauHoi) return sendJson(res, 400, { ok: false, error: 'missing-question' });
    const phienKey = typeof b.phienKey === 'string' && b.phienKey.trim() ? b.phienKey.trim().slice(0, 120) : 'anon';
    if (isRateLimited(phienKey)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    if (typeof onAsk !== 'function') return sendJson(res, 503, { ok: false, error: 'brain-unavailable' });

    const turnId = typeof b.turnId === 'string' && b.turnId.trim() ? b.turnId.trim().slice(0, 80) : taoTurnId();
    const lichSuPhien = Array.isArray(b.lichSuPhien) ? b.lichSuPhien.slice(-20) : [];
    let reflexLine = null;
    if (isV2) {
      const f1 = typeof onReflex === 'function'
        ? await onReflex({ hopDong: 'ai-live-v2', turnId, kenh, cauHoi, phienKey, lichSuPhien, nguCanhKhach: b.nguCanhKhach ?? null, factKeyDaBiet: b.factKeyDaBiet ?? null })
        : buildReflexFrame({ turnId, text: cauHoi, recentMessages: lichSuPhien.map((x) => ({ speaker: x?.speaker === 'bot' || x?.role === 'assistant' ? 'bot' : 'khach', text: String(x?.text ?? x?.content ?? ''), untrusted: true })) });
      reflexLine = {
        phase: 'reflex', turnId, xungHo: toAsciiXungHo(f1.xungHo), affectState: f1.affectState || 'casual',
        witLevel: Number(f1.witLevel) ? 1 : 0, loiMoDau: sanitizeValue(String(f1.loiMoDau || ''), companyPhones),
        mauCacheAmThanh: String(f1.mauCacheAmThanh || 'reflex_casual_chung_01'),
      };
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
      res.write(`${JSON.stringify(reflexLine)}\n`);
      res.flushHeaders?.();
    }

    const emitProgress = isV2 ? ({ message = '', toolNames = [], elapsedMs = 0 } = {}) => {
      if (res.writableEnded) return;
      res.write(`${JSON.stringify({ phase: 'progress', turnId, message: sanitizeValue(String(message || ''), companyPhones), tools: Array.isArray(toolNames) ? toolNames.map(String) : [], elapsedMs: Math.max(0, Math.round(Number(elapsedMs) || 0)) })}\n`);
    } : undefined;
    const emitDelta = isV2 ? ({ seq = 0, text = '', speechText = '', displayOnly = false } = {}) => {
      if (res.writableEnded) return;
      const safeText = sanitizeValue(String(text || ''), companyPhones);
      const isDisp = Boolean(displayOnly);
      const rawSp = isDisp ? '' : (speechText ? sanitizeValue(String(speechText), companyPhones) : compressLiveSpeech(safeText, { maxWords: 45, companyPhones }));
      if (safeText) res.write(`${JSON.stringify({ phase: 'delta', turnId, seq, text: safeText, speechText: rawSp, displayOnly: isDisp })}\n`);
    } : undefined;

    let raw;
    try {
      raw = await onAsk({
        hopDong: expectedContract, turnId, kenh, cauHoi, phienKey, lichSuPhien,
        ...(isV2 ? { nguCanhKhach: b.nguCanhKhach ?? null, factKeyDaBiet: b.factKeyDaBiet ?? null, streamDeltas: b.streamDeltas === true, emitProgress, emitDelta } : {}),
      });
    } catch (e) {
      if (!isV2) throw e;
      log?.error?.('[ai-live-bridge] v2 onAsk lỗi:', redact(e?.message));
      return res.end(`${JSON.stringify({
        phase: 'final', turnId, ok: false, hopDong: 'ai-live-v2', error: 'bridge-error',
        xungHo: reflexLine.xungHo, affectState: reflexLine.affectState, witLevel: 0,
        loiNoi: chuanHoaCauDoc(SAFE_TEXT), vanBanHienThi: SAFE_TEXT, manHinh: { noiDung: SAFE_TEXT, canCu: [] },
        loai: 'loi', congCu: [], bangChungCongCu: [], factKeyMoi: {}, chuDe: 'loi', state: 'bot', chuyenNguoi: false,
      })}\n`);
    }
    const { vanBanHienThi, loiNoi } = finalizeDisplayAndSpeech(raw, isV2 && kenh === 'live');
    const congCu = Array.isArray(raw?.congCu) ? raw.congCu.map((v) => sanitizeValue(v, companyPhones)) : [];
    const bangChungCongCu = Array.isArray(raw?.bangChungCongCu)
      ? raw.bangChungCongCu.map((v) => sanitizeValue(v, companyPhones))
      : (raw?.bangChungCongCu != null ? [sanitizeValue(raw.bangChungCongCu, companyPhones)] : []);
    const payload = {
      ok: true, hopDong: expectedContract, loiNoi, vanBanHienThi,
      loai: typeof raw?.loai === 'string' && raw.loai ? raw.loai : 'tra-loi',
      congCu, bangChungCongCu,
      state: typeof raw?.state === 'string' && raw.state ? raw.state : 'bot',
      chuyenNguoi: Boolean(raw?.chuyenNguoi),
    };
    if (!isV2) return sendJson(res, 200, payload);

    const safeWit = (raw?.chuyenNguoi || raw?.boChuaKiem || (raw?.bacDaChungMinh != null && raw.bacDaChungMinh < 8)) ? 0 : (Number(raw?.witLevel) ? 1 : 0);
    return res.end(`${JSON.stringify({
      phase: 'final', turnId, ...payload,
      xungHo: toAsciiXungHo(raw?.xungHo), affectState: raw?.affectState || 'casual', witLevel: safeWit,
      manHinh: extractLiveScreenCard(vanBanHienThi, raw?.manHinh, { companyPhones }),
      factKeyMoi: sanitizeValue(raw?.factKeyMoi && typeof raw.factKeyMoi === 'object' ? raw.factKeyMoi : {}, companyPhones),
      chuDe: typeof raw?.chuDe === 'string' && raw.chuDe ? raw.chuDe : 'chung',
    })}\n`);
  }

  function handler(req, res) {
    const pathName = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    const isV2 = pathName === ROUTE_V2;
    if (pathName !== ROUTE_V1 && !isV2) return false;
    if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'method-not-allowed' }); return true; }
    void handlePost(req, res, isV2).catch((e) => {
      log?.error?.('[ai-live-bridge] lỗi:', redact(e?.message));
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'bridge-error' });
      else if (isV2) try { res.end(`${JSON.stringify({ phase: 'final', ok: false, hopDong: 'ai-live-v2', error: 'bridge-error', loiNoi: chuanHoaCauDoc(SAFE_TEXT), vanBanHienThi: SAFE_TEXT, manHinh: { noiDung: SAFE_TEXT, canCu: [] }, state: 'bot', chuyenNguoi: false })}\n`); } catch {}
      else try { res.end(); } catch {}
    });
    return true;
  }

  return { handler };
}
