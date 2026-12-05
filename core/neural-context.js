// Đồng bộ ngữ cảnh thần kinh 3 tầng: phiên làm việc ↔ tóm tắt dài hạn ↔ hồ sơ khâu nối đa kênh (T1304).
// Tuân thủ Điều I (không gọi gửi tin) & Điều IX (che SĐT + bí mật tuyệt đối ở mọi đầu ra ngữ cảnh).
import { normVi } from './text.js';
import { redact } from './redact.js';
import { cheSdt, looksLikeHsCode, buildCompanyPhoneSet, DEFAULT_COMPANY_PHONES } from './sdt.js';
import { createMemorySummary } from './memory-summary.js';
import { countryCode, findCountryInText, tenNuoc } from '../packs/hs/input.js';

const DEFAULT_TTL_MS = 7_200_000;
const EXTRA_SECRETS = /\bsk-[\w-]{16,}|\bEAA[A-Za-z0-9]{20,}/g;
const RESET_RE = /^(?:hang moi|doi mon|mon khac|lam moi)\b/;
const REF_PRONOUN_RE = /\b(lo nay|mat hang nay|mat hang do|mon nay|mon do|hang nay|hang do|hang vua roi|cai nay|cai do|no)\b/;
const ORIGIN_SWITCH_RE = /\b(the con|con tu|neu nhap tu|doi sang)\b/;
const HS_RE = /(?<![\d/]|(?:\d[.,]))([1-9]\d{3})([.\s]?)(\d{2})\2(\d{2})(?![\d/]|(?:[.,]\d))/g;
const HAS_HS_RE = /\b[1-9]\d{3}(?:[.\s]?\d{2}){1,2}\b/;
const LABELED_ITEM_RE = /\b(?:ten hang|mat hang|san pham|mo ta)\s*[:=]\s*([^\n;]{3,})/;
const ROUTE_RE = /(?:từ|tu)\s+([a-z0-9\p{L}\s]{2,28}?)\s+(?:về|ve|đến|den|sang|tới|toi|->|→)\s+(tp\.?\s*hcm|tphcm|sài gòn|sai gon|hà nội|ha noi|hải phòng|hai phong|đà nẵng|da nang|việt nam|viet nam|[a-z0-9\p{L}\s.]{2,24}?)(?=\s+(?:cước|cuoc|giá|gia|thuế|thue|bao nhiêu|bao nhieu|thì sao|thi sao|là|la|được|duoc|không|khong|nhé|nhe|nha|ạ|a)\b|[,;\n?!]|$)/iu;
const PLACE_MAP = {
  'tp hcm': 'TP.HCM', tphcm: 'TP.HCM', 'sai gon': 'TP.HCM', 'ha noi': 'Hà Nội', 'hai phong': 'Hải Phòng',
  'da nang': 'Đà Nẵng', 'viet nam': 'Việt Nam', 'quang chau': 'Quảng Châu', 'dong hung': 'Đông Hưng',
  'bang tuong': 'Bằng Tường', 'tham quyen': 'Thâm Quyến', 'nghia o': 'Nghĩa Ô', 'trung quoc': 'Trung Quốc',
  'nhat ban': 'Nhật Bản', nhat: 'Nhật Bản', 'han quoc': 'Hàn Quốc', han: 'Hàn Quốc',
};
const STOP_WORDS = new Set((
  'lo nay do mat hang mon cai vua roi no the con tu neu nhap xuat khau doi sang ve di den toi o tai cua cho voi va '
  + 'hay hoac thi la co can muon phai duoc khong gi sao bao nhieu nao ra ma cung vay moi cu hon nhat ban trung quoc '
  + 'han thai lan my duc dai loan viet nam anh tq cn jp kr us gb de th tw vn quang chau dong hung bang tuong ha noi '
  + 'sai gon tp hcm tphcm hai phong da nang cuoc gia thue thu tuc giay phep kiem tra chuyen nganh shtt hs ma so uu '
  + 'dai c o form e d vat mfn acfta duong bo bien bay chinh ngach tieu fcl lcl ddp phi van chuyen ship tinh xem '
  + 'check hoi lai them nua giup em chi minh shop ad oz a nhe nha nang khoang tam loai khac lam uy thac tron goi '
  + 'kg kilo ky tan cbm m3 khoi kien thung cont container pallet'
).split(' '));

const pickPhones = (p, fb = DEFAULT_COMPANY_PHONES) => (p?.size || p?.length ? p : fb);
const mask = (s, allowPhones = DEFAULT_COMPANY_PHONES) => cheSdt(redact(String(s ?? '')), { allowPhones }).replace(/\bBearer\s+\*+/gi, '***').replace(EXTRA_SECRETS, '***');
const clean = (s, allowPhones = DEFAULT_COMPANY_PHONES) => mask(s, allowPhones).replace(/\s+/g, ' ').trim();
const parseNum = (s) => Number(String(s).replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.'));
const normPlace = (s, allowPhones = DEFAULT_COMPANY_PHONES) => PLACE_MAP[normVi(String(s ?? '').replace(/\./g, ' '))] || clean(s, allowPhones);

function parseLogistics(text, allowPhones = DEFAULT_COMPANY_PHONES) {
  const t = normVi(text);
  const mTon = /(\d+(?:[.,]\d+)?)\s*tan\b/.exec(t);
  const mKg = /(\d+(?:[.,]\d+)?)\s*(?:kg|kilo|ky|ki-lo|ki lo|can)\b/.exec(t);
  const mCbm = /(\d+(?:[.,]\d+)?)\s*(?:cbm|m3|khoi)\b/.exec(t);
  const w = mTon ? parseNum(mTon[1]) * 1000 : (mKg ? parseNum(mKg[1]) : null);
  const v = mCbm ? parseNum(mCbm[1]) : null;
  const rm = ROUTE_RE.exec(String(text ?? ''));
  return { weightKg: Number.isFinite(w) ? w : null, volumeCbm: Number.isFinite(v) ? v : null, route: rm ? `${normPlace(rm[1], allowPhones)} → ${normPlace(rm[2], allowPhones)}` : null };
}

export function firstValidHs(text) {
  for (const m of String(text ?? '').matchAll(HS_RE)) {
    const code = `${m[1]}${m[3]}${m[4]}`;
    if (looksLikeHsCode(code)) return code;
  }
  return null;
}

function mergeList(a = [], b = [], keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    const k = keyFn(item);
    if (k && !seen.has(k)) { seen.add(k); out.push(item); }
  }
  return out;
}

function pickOpenQuestion(session, allowPhones = DEFAULT_COMPANY_PHONES) {
  if (!session || typeof session !== 'object') return null;
  if (session.hoiLai?.cauHoi) return clean(session.hoiLai.cauHoi, allowPhones);
  if (typeof session.hoiLai === 'string' && session.hoiLai.trim()) return clean(session.hoiLai, allowPhones);
  if (session.choBoSung) return clean(session.choBoSung.cauHoi || (session.choBoSung.tenHang ? `Đang chờ bổ sung dữ kiện cho ${session.choBoSung.tenHang}` : 'Đang chờ bổ sung dữ kiện phân loại HS'), allowPhones);
  if (session.choXacNhanAnh) return 'Đang chờ khách xác nhận thông số đọc từ ảnh';
  return (session.hoSo?.choTraLoi || session.choKhachTraLoi) ? 'Đang chờ khách làm rõ mô tả mặt hàng' : null;
}

function hasExplicitNewItem(rawText) {
  const n = normVi(rawText);
  if (LABELED_ITEM_RE.test(n)) return true;
  return n.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w && !/^\d+(?:kg|kilo|ky|tan|cbm|m3)?$/.test(w) && !STOP_WORDS.has(w)).length >= 2;
}

/** Tạo bộ đồng bộ ngữ cảnh 3 tầng kết nối phiên, tóm tắt dài hạn và hồ sơ khâu nối. */
export function createNeuralContext({ store, identityStitch = null, sessionTtlMs = DEFAULT_TTL_MS, companyPhones = null, hotline = null, now = () => new Date() } = {}) {
  const mem = createMemorySummary({ maxRecentTurns: 12, maxBullets: 8 });
  const basePhones = pickPhones(companyPhones, hotline ? buildCompanyPhoneSet([hotline]) : DEFAULT_COMPANY_PHONES);

  function capture(convId, opts = {}) {
    const allowPhones = pickPhones(opts?.companyPhones, basePhones);
    const id = convId ? String(convId) : null;
    const nowIso = now().toISOString();
    const session = opts?.session && typeof opts.session === 'object'
      ? opts.session : (id ? (store?.sessions?.get?.(id, sessionTtlMs, nowIso) ?? {}) : {});
    const allMsgs = id ? (store?.messages?.recent?.(id, opts?.historyLimit ?? 50) ?? []) : [];
    const recentMessages = allMsgs.slice(-(opts?.recentLimit ?? 12)).map((m) => ({ speaker: m.speaker, text: clean(m.text, allowPhones), at: m.at ?? null }));
    const profile = id ? (identityStitch?.getProfileByConv?.(id) ?? null) : null;
    const customer = id ? (store?.customers?.get?.(id) ?? null) : null;

    const lastCust = [...allMsgs].reverse().find((m) => m?.speaker === 'khach' && String(m?.text ?? '').trim());
    const resetIdx = allMsgs.findLastIndex((m) => m?.speaker === 'khach' && RESET_RE.test(normVi(m.text)));
    const isReset = Boolean(opts?.resetActive) || Boolean(lastCust && RESET_RE.test(normVi(lastCust.text)));
    const activeMsgs = resetIdx >= 0 ? allMsgs.slice(resetIdx + 1) : allMsgs;

    const labels = mergeList(profile?.labels, customer?.labels, (l) => normVi(typeof l === 'string' ? l : l?.nhan ?? ''));
    const interests = mergeList(profile?.interests, customer?.interests, (i) => `${normVi(i?.mon ?? '')}|${i?.hs ?? ''}`)
      .map((i) => ({ ...i, ...(i?.mon ? { mon: clean(i.mon, allowPhones) } : {}) }));
    const links = profile?.linkedConvs ?? profile?.links ?? [];
    const linkedChannels = [...new Set(links.map((l) => (typeof l === 'string' ? l : l?.channel)).filter(Boolean))];
    const hasPhone = Boolean(profile?.hasPhone || customer?.phone);

    const hoSo = session.hoSo && typeof session.hoSo === 'object' ? session.hoSo : {};
    const moTaGop = typeof hoSo.moTaGop === 'string' ? hoSo.moTaGop : null;
    let activeItem = clean(hoSo.moTa || moTaGop || hoSo.tenHang || session.last?.tenHang || session.choBoSung?.tenHang || session.rfqProduct || interests[0]?.mon || '', allowPhones) || null;
    let activeHs = clean(session.last?.maHs || session.cauPhanLoai?.maHs || interests.find((i) => i?.hs)?.hs || '', allowPhones) || null;
    let activeOrigin = (hoSo.xuatXu && countryCode(hoSo.xuatXu)) || (session.xuatXu && countryCode(session.xuatXu))
      || findCountryInText([hoSo.moTa, hoSo.chuAnh].filter(Boolean).join(' ')) || null;

    let activeRoute = session.activeRoute ?? session.route ?? null;
    let activeWeightKg = session.activeWeightKg ?? session.weightKg ?? null;
    let activeVolumeCbm = session.activeVolumeCbm ?? session.volumeCbm ?? null;
    for (let i = activeMsgs.length - 1; i >= 0; i--) {
      const m = activeMsgs[i];
      if (m?.speaker !== 'khach' || !m?.text) continue;
      const logi = parseLogistics(m.text, allowPhones);
      if (activeWeightKg == null && logi.weightKg != null) activeWeightKg = logi.weightKg;
      if (activeVolumeCbm == null && logi.volumeCbm != null) activeVolumeCbm = logi.volumeCbm;
      if (!activeRoute && logi.route) activeRoute = logi.route;
      if (!activeOrigin) activeOrigin = findCountryInText(m.text);
      if (!activeHs) activeHs = firstValidHs(m.text);
    }
    if (isReset) { activeItem = null; activeHs = null; activeOrigin = null; }

    const baseSummary = mask(profile?.summary || session.episodicSummary || '', allowPhones).trim();
    const episodicSummary = mem.shouldSummarize(allMsgs) ? mem.buildEpisodicSummary(allMsgs, baseSummary) : (baseSummary || null);
    const p = session.pendingPaidCall;
    const pendingPaidCall = p && typeof p === 'object' && p.name ? { name: String(p.name), args: p.args ?? {}, reason: p.reason ?? null, createdAt: p.createdAt ?? null } : null;

    return {
      convId: id, activeItem, activeHs, activeOrigin, activeRoute, activeWeightKg, activeVolumeCbm,
      openHsQuestion: isReset ? null : pickOpenQuestion(session, allowPhones),
      pendingPaidCall, episodicSummary, interests, labels,
      personId: profile?.personId ?? null, linkedChannels, hasPhone, recentMessages,
    };
  }

  function formatPromptContext(snapshot, { maxChars = 1200, companyPhones: callPhones = null } = {}) {
    if (!snapshot || typeof snapshot !== 'object') return '';
    const allowPhones = pickPhones(callPhones, basePhones);
    const lines = [];
    if (snapshot.activeItem) lines.push(`- Mặt hàng đang xử lý: ${snapshot.activeItem}`);
    if (snapshot.activeHs) lines.push(`- Mã HS đang theo: ${snapshot.activeHs}`);
    if (snapshot.activeOrigin) {
      const name = tenNuoc(snapshot.activeOrigin);
      lines.push(`- Xuất xứ: ${name !== snapshot.activeOrigin ? `${snapshot.activeOrigin} (${name})` : snapshot.activeOrigin}`);
    }
    const logi = [snapshot.activeRoute ? `Tuyến ${snapshot.activeRoute}` : '', snapshot.activeWeightKg != null ? `${snapshot.activeWeightKg} kg` : '', snapshot.activeVolumeCbm != null ? `${snapshot.activeVolumeCbm} m3` : ''].filter(Boolean);
    if (logi.length) lines.push(`- Vận chuyển: ${logi.join(' · ')}`);
    if (snapshot.openHsQuestion) lines.push(`- Câu hỏi HS đang mở: ${snapshot.openHsQuestion}`);
    if (snapshot.pendingPaidCall?.name) lines.push(`- Công cụ chờ duyệt: ${snapshot.pendingPaidCall.name}${snapshot.pendingPaidCall.reason ? ` (${snapshot.pendingPaidCall.reason})` : ''}`);
    if (snapshot.episodicSummary) lines.push(`- Tóm tắt dài hạn: ${clean(snapshot.episodicSummary, allowPhones)}`);
    if (snapshot.personId || snapshot.linkedChannels?.length) {
      const ch = snapshot.linkedChannels?.length ? snapshot.linkedChannels.join(', ') : '1 kênh';
      const lbl = (snapshot.labels || []).map((l) => (typeof l === 'string' ? l : l?.nhan)).filter(Boolean).slice(0, 4).join(', ');
      lines.push(`- Hồ sơ khách (${snapshot.personId || 'tạm'}): [${ch}], ${snapshot.hasPhone ? 'đã có SĐT' : 'chưa có SĐT'}${lbl ? `, nhãn: ${lbl}` : ''}`);
    }
    if (!lines.length) return '';
    const text = mask(lines.join('\n'), allowPhones).trim();
    const limit = Math.max(0, Number(maxChars) || 1200);
    return text.length <= limit ? text : (limit >= 4 ? text.slice(0, limit - 3).trimEnd() + '...' : text.slice(0, limit));
  }

  function enrichQuery(rawText, snapshot, opts = {}) {
    const raw = String(rawText ?? '');
    if (!raw.trim() || !snapshot || raw.includes('[Ngữ cảnh:')) return raw;
    const norm = normVi(raw);
    if (RESET_RE.test(norm) || (!REF_PRONOUN_RE.test(norm) && !ORIGIN_SWITCH_RE.test(norm))) return raw;
    if (HAS_HS_RE.test(raw) || hasExplicitNewItem(raw)) return raw;
    const allowPhones = pickPhones(opts?.companyPhones, basePhones);
    const newOrigin = findCountryInText(raw);
    const parts = [
      snapshot.activeItem,
      snapshot.activeHs ? `HS ${snapshot.activeHs}` : '',
      snapshot.activeOrigin && !newOrigin ? `Xuất xứ ${snapshot.activeOrigin}` : '',
      snapshot.activeWeightKg != null && !/\d+\s*(?:kg|tan|tấn|kilo|ky)/i.test(norm) ? `${snapshot.activeWeightKg} kg` : '',
      snapshot.activeRoute && !ROUTE_RE.test(raw) ? snapshot.activeRoute : '',
    ].filter(Boolean);
    return parts.length ? `${raw.trim()} [Ngữ cảnh: ${clean(parts.join(' · '), allowPhones)}]` : raw;
  }

  return { capture, formatPromptContext, enrichQuery };
}
