// Đầu nối oz-khach-api & webhook outbox BVDLCN (Spec 048 + 050 + 058 + 059, 0-dep ngoài, fail-open khi đọc).
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { redact, findLeak } from './redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from './sdt.js';

export const OUTBOX_REPLAY_WINDOW_GIAY = 300;

export const KENH_HOP_LE = new Set([
  'zalo_oa', 'zalo_bot', 'zalo_personal', 'messenger_fanpage',
  'web_letan', 'web_tro_ly', 'ai_live', 'mcp_oauth', 'oz_freight', 'ozsource',
]);
export const TRUONG_CAM_ERP_CHUAN = new Set(['pricecny', 'rmb', 'orderledger', 'tk131', 'tk331', 'notenoibo']);
const TRUONG_CAM_MO_RONG = new Set([...TRUONG_CAM_ERP_CHUAN, 'giacny', 'cny', 'pricermb', 'giarmb', 'tygiacny', 'tygiarmb', 'fxratesnapshot', 'bankaccount', 'creditlimitvnd', 'creditusedvnd', 'totalrevenuecent']), KHOA_TIEN_TE = /^(?:loaitien|tiente|currency|donvitien)$/i;
const KENH_MAP = new Map([
  ['web-chat', 'web_letan'], ['webchat', 'web_letan'], ['web_letan', 'web_letan'],
  ['messenger', 'messenger_fanpage'], ['facebook', 'messenger_fanpage'], ['fb_page', 'messenger_fanpage'], ['fb-page', 'messenger_fanpage'], ['fanpage', 'messenger_fanpage'], ['messenger_fanpage', 'messenger_fanpage'],
  ['zalo-oa', 'zalo_oa'], ['zalo_oa', 'zalo_oa'], ['zalo_personal', 'zalo_personal'], ['zalo-personal', 'zalo_personal'],
  ['ai-live', 'ai_live'], ['web-1-1', 'ai_live'], ['ai_live', 'ai_live'], ['zalo-bot', 'zalo_bot'], ['zalo', 'zalo_bot'], ['zalo_bot', 'zalo_bot'],
]);
const CTRL_INVIS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const INJECT_TAG_RE = /<\/?(?:system|developer|assistant|tool_call|untrusted_history|ngu_canh_khong_tin_cay|ngu_canh_khach_khong_tin_cay)\b[^>]*>|<\|im_(?:start|end)\|>/gi;
const FAIL_CLOSED_RES = [/\bOZ_KHACH_INTERNAL_KEY\b/, /\b(?:system_prompt|developer_prompt)\b/i];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ERP_VAL_RE = /(?<![\p{L}])(?:(?<![\p{L}\p{N}])\d+(?:[.,]\d+)*\s*)?(?:rmb|cny|ndt|nhân\s*dân\s*tệ|nhan\s*dan\s*te|人民币)(?:\s*\d+(?:[.,]\d+)*(?![\p{L}\p{N}]))?(?![\p{L}])|(?<![\p{L}\p{N}])(?:price_?cny|gia_?cny|price_?rmb|gia_?rmb|ty_?gia_?(?:cny|rmb)|fx_?rate_?snapshot|tk_?131|tk_?331|order_?ledger|note_?noi_?bo|bank_?account|credit_?limit_?vnd|credit_?used_?vnd|total_?revenue_?cent)(?![\p{L}\p{N}])|(?:cn\s*[¥￥](?:\s*\d+(?:[.,]\d+)*(?!\d))?|(?<![jJ][pP])[¥￥]\s*\d+(?:[.,]\d+)*(?!\d)|\d+(?:[.,]\d+)*\s*[¥￥])|(?<![\p{L}\p{N}])\d+(?:[.,]\d+)?\s*(?:(?:vạn|van|nghìn|nghin|ngàn|ngan|triệu|trieu|trăm|tram)\s*(?:tệ|te)|tệ|đồng\s*tệ|元|块)(?![\p{L}\p{N}])/giu;
const chuanUuid = (v) => (typeof v === 'string' && UUID_RE.test(v.trim()) ? v.trim() : null), cleanOb = (v) => (typeof v === 'string' && !v.includes(',') ? v.replace(CTRL_INVIS_RE, '').trim().slice(0, 128) : '');
const redLog = (e) => cheSdt(redact(e?.message || String(e ?? '')), { allowPhones: DEFAULT_COMPANY_PHONES });
const maskText = (s) => cheSdt(redact(String(s ?? '').replace(CTRL_INVIS_RE, '').replace(ERP_VAL_RE, '[ngoai-te]')), { allowPhones: DEFAULT_COMPANY_PHONES });
const pickDefined = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

export function chuanKenhKhachApi(kenh) {
  const k = String(kenh ?? '').trim().toLowerCase();
  return KENH_MAP.get(k) ?? (KENH_HOP_LE.has(k) ? k : 'zalo_bot');
}

export function loaiTruongCamErp(duLieu, sau = 0) {
  if (duLieu === null || duLieu === undefined) return duLieu;
  if (typeof duLieu === 'string') return maskText(duLieu);
  if (typeof duLieu === 'number') return Number.isFinite(duLieu) ? duLieu : null;
  if (typeof duLieu === 'boolean') return duLieu;
  if (duLieu instanceof Date) return Number.isNaN(duLieu.getTime()) ? null : duLieu.toISOString();
  if (sau > 12) return null;
  if (Array.isArray(duLieu)) return duLieu.map((x) => loaiTruongCamErp(x, sau + 1));
  if (typeof duLieu === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(duLieu)) {
      const nk = String(k).toLowerCase().replace(/[_-]/g, ''); if (v !== undefined && !TRUONG_CAM_MO_RONG.has(nk) && !(KHOA_TIEN_TE.test(nk) && typeof v === 'string' && /^(?:rmb|cny|ndt|nhân\s*dân\s*tệ|nhan\s*dan\s*te|人民币)$/i.test(v.trim()))) out[k] = loaiTruongCamErp(v, sau + 1);
    }
    return out;
  }
  return null;
}

export function lamSachChuoiKhach(tho, { toiDaKyTu = 2400 } = {}) {
  if (tho === null || tho === undefined) return '';
  const clean = String(tho).replace(CTRL_INVIS_RE, '').replace(INJECT_TAG_RE, ' ').replace(ERP_VAL_RE, '[ngoai-te]');
  const masked = cheSdt(redact(clean), { allowPhones: DEFAULT_COMPANY_PHONES }).replace(/[ \t]{2,}/g, ' ').trim();
  const cap = Number.isFinite(Number(toiDaKyTu)) && Number(toiDaKyTu) > 0 ? Math.trunc(Number(toiDaKyTu)) : 2400;
  const sach = masked.slice(0, cap).trim();
  return sach && findLeak(sach, FAIL_CLOSED_RES) === null ? sach : '';
}

const lamSachDuLieuKhach = (v) => {
  const walk = (x) => (typeof x === 'string' ? lamSachChuoiKhach(x) : Array.isArray(x) ? x.map(walk)
    : (x && typeof x === 'object') ? Object.fromEntries(Object.entries(x).map(([k, val]) => [k, walk(val)])) : x);
  return walk(loaiTruongCamErp(v));
};

export function taoChuKyOutbox(payloadJson, secret, timestampSec) {
  if (typeof secret !== 'string' || !secret) return '';
  const bodyBuf = Buffer.isBuffer(payloadJson) ? payloadJson : Buffer.from(String(payloadJson ?? ''), 'utf8');
  const mac = createHmac('sha256', secret);
  const tsStr = timestampSec !== undefined && timestampSec !== null ? String(timestampSec).trim() : '';
  return `sha256=${(tsStr ? mac.update(`${tsStr}.`, 'utf8') : mac).update(bodyBuf).digest('hex')}`;
}

export function xacMinhChuKyOutbox(rawBody, chuKyNhan, secret, timestampOrOpts, maxAgeGiay = OUTBOX_REPLAY_WINDOW_GIAY, nowMs = Date.now()) {
  if (typeof chuKyNhan !== 'string' || !chuKyNhan.trim() || typeof secret !== 'string' || !secret || rawBody == null) return false;
  const opts = timestampOrOpts !== null && typeof timestampOrOpts === 'object' && !Array.isArray(timestampOrOpts) ? timestampOrOpts : null;
  const rawTs = opts ? opts.timestampSec : timestampOrOpts;
  const windowSec = opts ? (opts.maxAgeGiay ?? OUTBOX_REPLAY_WINDOW_GIAY) : maxAgeGiay;
  const nowSec = Math.floor(Number(opts ? (opts.nowMs ?? Date.now()) : nowMs) / 1000);
  let tsStr;
  if (opts?.requireTimestamp || rawTs !== undefined) {
    if (rawTs === null || rawTs === undefined || typeof rawTs === 'object' || typeof rawTs === 'boolean') return false;
    tsStr = String(rawTs).trim();
    const ts = Number(tsStr);
    if (!/^\d{1,13}$/.test(tsStr) || !Number.isSafeInteger(ts) || ts <= 0 || !Number.isFinite(nowSec) || !Number.isFinite(windowSec) || windowSec < 0) return false;
    if (Math.abs(nowSec - ts) > windowSec) return false;
  }
  const expected = taoChuKyOutbox(rawBody, secret, tsStr);
  if (!expected) return false;
  const a = Buffer.from(chuKyNhan.trim(), 'utf8'), b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

function chuanUrlGoc(raw) {
  try { const u = new URL(String(raw ?? '').trim()); return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password ? `${u.origin}${u.pathname}`.replace(/\/+$/, '') : ''; } catch { return ''; }
}
export function createKhachApiAdapter({
  env = process.env, baseUrl, internalKey, tenantId, fetchImpl = globalThis.fetch,
  timeoutMs = 1200, nguCanhTimeoutMs = 600, snapshotTimeoutMs = 250, snapshotCacheTtlMs = 15_000, now = () => Date.now(), log = console,
} = {}) {
  const urlGoc = chuanUrlGoc(baseUrl ?? env?.OZ_KHACH_API_URL);
  const khoa = String(internalKey ?? env?.OZ_KHACH_INTERNAL_KEY ?? '').trim();
  const tenantRaw = String(tenantId ?? env?.OZ_KHACH_TENANT_ID ?? '').trim();
  if (!urlGoc || !khoa) {
    const skip = async () => ({ ok: false, skipped: true });
    return { bat: false, layNguCanh: async () => null, laySnapshot: async () => null, capNhatLuot: skip, xacThucDinhDanh: skip, ghiSuKienTruyNguyen: skip, xoaCacheSnapshot: () => false };
  }
  const snapCache = new Map();
  function xoaCacheSnapshot({ kenh, dinhDanhKenh } = {}) {
    const dd = String(dinhDanhKenh ?? '').trim();
    if (!dd) { snapCache.clear(); return true; }
    if (kenh) return snapCache.delete(`${chuanKenhKhachApi(kenh)}:${dd}`);
    let removed = false;
    for (const k of snapCache.keys()) if (k.endsWith(`:${dd}`)) { snapCache.delete(k); removed = true; }
    return removed;
  }
  async function goiApi(path, { method = 'GET', body, timeout = timeoutMs } = {}) {
    if (typeof fetchImpl !== 'function') return null;
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), Math.max(1, Number(timeout) || timeoutMs));
    timer.unref?.();
    try {
      const headers = { Authorization: `Bearer ${khoa}`, ...(tenantRaw ? { 'x-tenant-id': tenantRaw } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) };
      const res = await fetchImpl(`${urlGoc}${path}`, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), signal: ac.signal });
      return { ok: Boolean(res?.ok), status: Number(res?.status ?? 0), data: await res.json().catch(() => null) };
    } catch (e) { log?.warn?.('[khach-api] lỗi gọi API:', redLog(e)); return null; }
    finally { clearTimeout(timer); }
  }
  const okData = (r, extra = {}) => ({ ok: true, status: r.status, ...extra, ...(r.data && typeof r.data === 'object' ? loaiTruongCamErp(r.data) : {}) });
  async function layNguCanh({ kenh, dinhDanhKenh, cuocId, timeoutMs: tMs } = {}) {
    const dd = String(dinhDanhKenh ?? '').trim();
    if (!dd) return null;
    const cuocUuid = chuanUuid(cuocId), r = await goiApi('/api/v1/khach/ngu-canh', { method: 'POST', timeout: tMs ?? nguCanhTimeoutMs, body: { kenh: chuanKenhKhachApi(kenh), dinhDanhKenh: dd, ...(cuocUuid ? { cuocId: cuocUuid } : {}) } });
    if (!r) return null;
    if (r.status === 404) return { ok: true, timThay: false, cuocId: null, khachId: null, phienBan: null, trangThaiPhong: 'MO', daXacThuc: false, coSalePhuTrach: false, trangThaiLoHang: null, nguCanhLoiNhac: '', briefingCard: null };
    if (!r.ok || !r.data || typeof r.data !== 'object') return null;
    const d = r.data;
    return {
      ok: true, timThay: d.timThay !== false, cuocId: d.cuocId ?? null, khachId: d.khachId ?? null, phienBan: d.phienBan ?? null,
      trangThaiPhong: d.trangThaiPhong ?? 'MO', daXacThuc: Boolean(d.daXacThuc), coSalePhuTrach: Boolean(d.coSalePhuTrach),
      trangThaiLoHang: d.trangThaiLoHang ?? null, nguCanhLoiNhac: lamSachChuoiKhach(d.nguCanhLoiNhac ?? ''),
      briefingCard: d.briefingCard != null ? lamSachDuLieuKhach(d.briefingCard) : null,
    };
  }
  async function laySnapshot({ kenh, dinhDanhKenh, timeoutMs: tMs } = {}) {
    const dd = String(dinhDanhKenh ?? '').trim();
    if (!dd) return null;
    const kenhChuan = chuanKenhKhachApi(kenh), cacheKey = `${kenhChuan}:${dd}`, cached = snapCache.get(cacheKey);
    if (cached && now() - cached.at < snapshotCacheTtlMs) { snapCache.delete(cacheKey); snapCache.set(cacheKey, cached); return cached.val; }
    if (cached) snapCache.delete(cacheKey);
    const r = await goiApi(`/api/v1/khach/snapshot?kenh=${encodeURIComponent(kenhChuan)}&dinhDanhKenh=${encodeURIComponent(dd)}`, { method: 'GET', timeout: tMs ?? snapshotTimeoutMs });
    if (!r?.ok || !r.data || typeof r.data !== 'object') return null;
    const clean = lamSachDuLieuKhach(r.data);
    if (snapCache.size >= 256) snapCache.delete(snapCache.keys().next().value);
    snapCache.set(cacheKey, { at: now(), val: clean });
    return clean;
  }
  async function capNhatLuot({ kenh, dinhDanhKenh, cuocId, nguon = 'bot', phienBan, tinNhan, trangThaiLoHang, trangThaiPhong, tomTatCuoc, matHangQuanTam, tuyenQuen, nhan, idemKey } = {}) {
    const dd = String(dinhDanhKenh ?? '').trim();
    if (!dd) return { ok: false, skipped: true };
    const kenhChuan = chuanKenhKhachApi(kenh), cuocUuid = chuanUuid(cuocId);
    const r = await goiApi('/api/v1/khach/cap-nhat-luot', { method: 'POST', body: pickDefined({ kenh: kenhChuan, dinhDanhKenh: dd, cuocId: cuocUuid || undefined, nguon, phienBan, trangThaiLoHang, trangThaiPhong, idemKey: idemKey || randomUUID(), ...loaiTruongCamErp(pickDefined({ tinNhan, tomTatCuoc, matHangQuanTam, tuyenQuen, nhan })) }) });
    if (!r) return { ok: false, status: 0, loi: 'LOI_KET_NOI' };
    if (r.status === 409) {
      xoaCacheSnapshot({ kenh: kenhChuan, dinhDanhKenh: dd });
      const d = r.data;
      return { ok: false, status: 409, loi: d?.loi || 'PHIEN_BAN_CU_HUMAN', xungDotHuman: (d?.trangThaiPhong === 'HUMAN' || d?.loi === 'PHIEN_BAN_CU_HUMAN'), trangThaiPhong: d?.trangThaiPhong || 'HUMAN', cuocId: d?.cuocId || cuocUuid || null, phienBan: d?.phienBanHienTai ?? d?.phienBan ?? null };
    }
    if (!r.ok) return { ok: false, status: r.status, loi: r.data?.loi || 'LOI_CAP_NHAT' };
    xoaCacheSnapshot({ kenh: kenhChuan, dinhDanhKenh: dd });
    return okData(r);
  }
  async function xacThucDinhDanh({ kenh, dinhDanhKenh, sdt, dongYBvdlcn, xungHo, tenHienThi, email, taiKhoanId, taiKhoanCongId, erpUserId } = {}) {
    const dd = String(dinhDanhKenh ?? '').trim();
    if (!dd) return { ok: false, skipped: true };
    const kenhChuan = chuanKenhKhachApi(kenh), r = await goiApi('/api/v1/khach/xac-thuc-dinh-danh', { method: 'POST', body: pickDefined({ kenh: kenhChuan, dinhDanhKenh: dd, sdt, dongYBvdlcn, email, taiKhoanId: taiKhoanId ?? taiKhoanCongId, erpUserId, ...loaiTruongCamErp(pickDefined({ xungHo, tenHienThi })) }) });
    if (!r?.ok) return { ok: false, status: r?.status ?? 0, loi: r?.data?.loi || 'LOI_XAC_THUC' };
    xoaCacheSnapshot({ kenh: kenhChuan, dinhDanhKenh: dd });
    return okData(r);
  }
  async function ghiSuKienTruyNguyen({ kenh, dinhDanhKenh, cuocId, attribution, thuTuCham = 'INTERACTION_TOUCH', idemKey } = {}) {
    const dd = String(dinhDanhKenh ?? '').trim();
    if (!dd) return { ok: false, skipped: true };
    const kenhChuan = chuanKenhKhachApi(kenh), cuocUuid = chuanUuid(cuocId), key = idemKey || randomUUID();
    let fallback = false, r = await goiApi('/api/v1/khach/truy-nguyen-nguon', { method: 'POST', body: { kenh: kenhChuan, dinhDanhKenh: dd, ...(cuocUuid ? { cuocId: cuocUuid } : {}), attribution: loaiTruongCamErp(attribution ?? {}), thuTuCham, idemKey: key } });
    if (r?.status === 404) { fallback = true; r = await goiApi('/api/v1/khach/su-kien', { method: 'POST', body: { kenh: kenhChuan, dinhDanhKenh: dd, ...(cuocUuid ? { cuocId: cuocUuid } : {}), loai: 'SU_KIEN_HE_THONG', nguon: 'zalo-bot:attribution', noiDung: 'cap_nhat_nguon_khach', duLieu: loaiTruongCamErp({ thuTuCham, attribution }), idemKey: key } }); }
    return r?.ok ? okData(r, { fallback }) : { ok: false, status: r?.status ?? 0, fallback };
  }
  return { bat: true, layNguCanh, laySnapshot, capNhatLuot, xacThucDinhDanh, ghiSuKienTruyNguyen, xoaCacheSnapshot };
}

const sendJson = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };

function readRawBuf(req, maxBytes) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0, tooBig = false, settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    req.on('data', (c) => { const b = Buffer.isBuffer(c) ? c : Buffer.from(c); if ((total += b.length) > maxBytes) { tooBig = true; chunks.length = 0; return; } chunks.push(b); });
    req.on('end', () => done(tooBig ? { status: 413, error: 'payload-too-large' } : { rawBuf: Buffer.concat(chunks) }));
    req.on('error', () => done({ status: 400, error: 'invalid-body' }));
  });
}

export function createKhachOutboxWebhookHandler({
  outboxSecret = '', store = null, identityStitch = null, attributionStore = null, longTermMemory = null, khachApi = null, onErase = null,
  webhookPath = '/api/webhooks/khach-outbox', maxBodyBytes = 65_536, replayWindowGiay = OUTBOX_REPLAY_WINDOW_GIAY, now = () => new Date(), log = console,
} = {}) {
  const seenOutbox = new Set(), secret = String(outboxSecret ?? '').trim();

  async function handlePost(req, res) {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method-not-allowed' });
    if (!secret) return sendJson(res, 503, { ok: false, error: 'outbox-secret-not-configured' });
    const bodyRes = await readRawBuf(req, maxBodyBytes);
    if (bodyRes.error) return sendJson(res, bodyRes.status, { ok: false, error: bodyRes.error });

    const h = Object.fromEntries(Object.entries(req.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    const rawSig = h['x-oz-chu-ky'] ?? h['x-khach-signature'] ?? h['x-oz-signature'] ?? h['x-outbox-signature'] ?? h['x-signature-256'] ?? h['x-signature'] ?? '';
    const rawTs = h['x-oz-timestamp'] ?? h['x-khach-timestamp'] ?? h['x-timestamp'];
    const okSig = !Array.isArray(rawSig) && !Array.isArray(rawTs) && xacMinhChuKyOutbox(bodyRes.rawBuf, rawSig, secret, {
      timestampSec: rawTs, maxAgeGiay: replayWindowGiay, nowMs: now().getTime(), requireTimestamp: true,
    });
    if (!okSig) return sendJson(res, 401, { ok: false, error: 'invalid-signature' });

    let body = null;
    try { body = JSON.parse(bodyRes.rawBuf.toString('utf8')); } catch {}
    if (!body || typeof body !== 'object' || Array.isArray(body)) return sendJson(res, 400, { ok: false, error: 'invalid-json' });

    const outboxId = cleanOb(h['x-oz-outbox-id']) || cleanOb(String(body.outboxId ?? body.id ?? body.suKienId ?? '')) || createHash('sha256').update(bodyRes.rawBuf).digest('hex');
    const metaKey = `bvdlcn:${outboxId}`;
    if (seenOutbox.has(outboxId) || store?.meta?.get?.(metaKey)) return sendJson(res, 200, { ok: true, outboxId, duplicate: true, erasedConvs: [] });

    const nowIso = now().toISOString(), erasedConvs = [];
    if (body.suKien === 'XOA_DU_LIEU_BVDLCN') {
      const convIds = new Set(), khId = cleanOb(String(body.duLieu?.khachId ?? ''));
      for (const dd of [...(Array.isArray(body.duLieu?.dinhDanhKenhList) ? body.duLieu.dinhDanhKenhList : []), ...(longTermMemory?.linkedConvs?.(khId) || [])]) { const s = String(dd ?? '').trim(); if (s) convIds.add(s); }
      for (const item of Array.isArray(body.duLieu?.cacLienKetKenh) ? body.duLieu.cacLienKetKenh : []) {
        const dd = String(item?.dinhDanhKenh ?? '').trim(); if (!dd) continue;
        convIds.add(dd); if (chuanKenhKhachApi(item?.kenh) === 'web_letan' && !dd.startsWith('web:')) convIds.add(`web:${dd}`);
        khachApi?.xoaCacheSnapshot?.({ kenh: item?.kenh, dinhDanhKenh: dd });
      }
      const lyDo = lamSachChuoiKhach(body.duLieu?.lyDo ?? 'yeu_cau_khach', { toiDaKyTu: 200 }) || 'yeu_cau_khach';
      for (const cid of convIds) {
        const coHoSo = Boolean(store?.customers?.get?.(cid)), soTin = Number(store?.messages?.deleteConv?.(cid) ?? 0), bare = cid.startsWith('web:') ? cid.slice(4) : '';
        store?.customers?.deleteChat?.(cid);
        for (const sk of [cid, `graph:${cid}`, `ailive:${cid}`, ...(bare ? [bare, `graph:${bare}`, `ailive:${bare}`] : [])]) store?.sessions?.delete ? store.sessions.delete(sk) : store?.sessions?.set?.(sk, {}, nowIso);
        identityStitch?.eraseConv?.(cid); attributionStore?.erase?.(cid); longTermMemory?.eraseConv?.(cid, { purgeShared: true, khachId: khId || null }); khachApi?.xoaCacheSnapshot?.({ dinhDanhKenh: cid }); onErase?.(cid); store?.emitErase?.(cid, { purgeShared: true });
        store?.audit?.add?.({ at: nowIso, conv_id: cid, chat_id: cid, type: 'erase', data: { by: 'oz-khach-api:bvdlcn', outboxId, lyDo, convId: cid, messages: soTin, customers: coHoSo } });
        erasedConvs.push(cid);
      }
    }
    if (seenOutbox.size >= 1024) seenOutbox.delete(seenOutbox.values().next().value);
    seenOutbox.add(outboxId); store?.meta?.set?.(metaKey, nowIso);
    return sendJson(res, 200, { ok: true, outboxId, erasedConvs });
  }

  return function khachOutboxHandler(req, res) {
    if (new URL(req.url || '/', 'http://127.0.0.1').pathname !== webhookPath) return false;
    handlePost(req, res).catch((e) => {
      log?.error?.('[khach-outbox] lỗi:', redLog(e));
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'internal-error' });
      else try { res.end(); } catch {}
    });
    return true;
  };
}
