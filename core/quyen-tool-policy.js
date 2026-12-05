// core/quyen-tool-policy.js — Phân loại 28 công cụ Cổng OZ, làm sạch schema Gemini, lọc AI_CHUA_KIEM & chống bịa (Spec 009).
import { createTenantProfile } from './export-tenant-adapter.js';
import { normVi, extractMoney } from './text.js';
import { evidenceNumbers } from './gate-decide.js';
import { redact } from './redact.js';
import { cheSdt, findPhoneSpans, DEFAULT_COMPANY_PHONES } from './sdt.js';
import { soHieuList } from '../packs/hs/input.js';
import { maDaNeu } from '../packs/hs/brain.js';

const MIEN_PHI = [
  'tim_ma_hs', 'tra_thue', 'tra_thu_tuc_nhap_khau', 'tra_cay_hs', 'tra_chu_giai', 'tra_tien_le',
  'tra_hieu_luc_van_ban', 'tra_y_kien_wco', 'tra_thong_tin_nhap_khau', 'so_tay_questions',
  'soat_to_khai', 'tra_ket_qua_lam_ro_shtt',
];
const CAM = [
  'gui_phan_hoi', 'bao_loi', 'yeu_cau_dat_qua_oz', 'yeu_cau_chuyen_gia_oz',
  'xem_tai_khoan', 'bo_sung_du_kien', 'ket_qua_phan_loai', 'ket_qua_soat',
];
const TINH_DIEM = [
  'phan_loai_hs', 'sinh_mo_ta_khai_bao', 'kiem_tra_shtt', 'kiem_tra_shtt_anh',
  'nhan_dien_shtt_san_pham', 'kiem_ma_to_khai', 'soan_ho_so_giai_trinh', 'dinh_danh_hang',
];

export const TOOL_TIERS = Object.freeze({
  ...Object.fromEntries(MIEN_PHI.map((n) => [n, 'mien_phi'])),
  ...Object.fromEntries(CAM.map((n) => [n, 'cam'])),
  ...Object.fromEntries(TINH_DIEM.map((n) => [n, 'tinh_diem'])),
});

const GEMINI_TYPES = new Set(['STRING', 'NUMBER', 'INTEGER', 'BOOLEAN', 'ARRAY', 'OBJECT']);
const CORE_STICKY = ['tim_ma_hs', 'tra_thue', 'tra_thu_tuc_nhap_khau'];
const LEGAL_STICKY = [...CORE_STICKY, 'tra_chu_giai', 'tra_hieu_luc_van_ban'];
const LEGAL_TOOL_RE = /\b(chu giai|hieu luc|van ban|nghi dinh|thong tu|quyet dinh|qcvn|luat|ktcl|ktcn|tien kiem|hau kiem|tach|gop|nhom \d{4})\b|\d{1,4}\/\d{4}/;
const DOC_FULL_RE = /(?<![\p{L}\d/])\d{1,5}\/[0-9]{4}\/[A-ZĐƠƯĂÂÊÔa-zđơưăâêô0-9-]+(?![\p{L}\d/])/gu;
const HS_TOKEN_RE = /(?<![\d/]|(?:\d[.,]))(\d{4}(?:[.\s]?\d{2}){0,2})(?![\d/]|(?:[.,]\d))/g;
const PCT_RE = /(\d+(?:[.,]\d+)?)\s*(?:%|(?:phần\s*trăm|phan\s*tram)(?![\p{L}\p{N}]))/giu;
const FX_MONEY_RE = /(?<![\p{N}.,])(\d+(?:[.,]\d+)*)\s*(?:đô|usd|tệ|rmb)(?![\p{L}\p{N}])/giu;
const parseAmt = (raw) => {
  const p = String(raw).split(/[.,]/);
  return p.length === 1 ? Number(raw) : (p.at(-1).length === 3 ? Number(p.join('')) : Number(`${p.slice(0, -1).join('')}.${p.at(-1)}`));
};
export const stripAngleAndCtrl = (s) => String(s ?? '').replace(/[<>]/g, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ').trim();
const DISCLAIMER = '(Mã HS là gợi ý tham khảo, anh/chị đối chiếu thực tế khi khai báo nhé ạ.)';
const EMPTY_FALLBACK = 'Dạ em chưa có đủ dữ liệu tra cứu xác thực từ hệ thống cho câu này ạ. Anh/chị nhắn thêm thông tin hàng hoặc để em chuyển chuyên viên OZ hỗ trợ trực tiếp nhé.';

export function classifyTool(name) {
  return TOOL_TIERS[String(name ?? '').trim()] ?? 'tinh_diem';
}

export function sanitizeGeminiSchema(schema, depth = 0) {
  if (!schema || typeof schema !== 'object' || depth > 8) return { type: 'OBJECT', properties: {} };
  let rawType = Array.isArray(schema.type) ? schema.type.find((x) => x && x !== 'null') : schema.type;
  if (!rawType && Array.isArray(schema.anyOf || schema.oneOf)) {
    const b = (schema.anyOf || schema.oneOf).find((x) => x?.type && x.type !== 'null');
    if (b) return sanitizeGeminiSchema(b, depth + 1);
  }
  const upper = String(rawType || (schema.properties ? 'OBJECT' : schema.items ? 'ARRAY' : 'STRING')).toUpperCase();
  const type = GEMINI_TYPES.has(upper) ? upper : 'STRING';
  const out = { type };
  if (typeof schema.description === 'string' && schema.description.trim()) out.description = schema.description.trim().slice(0, 300);
  if (Array.isArray(schema.enum) && type === 'STRING') out.enum = schema.enum.map(String).slice(0, 32);
  if (type === 'ARRAY') out.items = sanitizeGeminiSchema(schema.items || { type: 'STRING' }, depth + 1);
  if (type === 'OBJECT') {
    const props = {};
    for (const [k, v] of Object.entries(schema.properties || {})) {
      if (v && typeof v === 'object') props[k] = sanitizeGeminiSchema(v, depth + 1);
    }
    out.properties = props;
    if (Array.isArray(schema.required)) {
      const req = schema.required.filter((k) => Object.prototype.hasOwnProperty.call(props, k));
      if (req.length) out.required = req;
    }
  }
  return out;
}

export function selectAgentTools(allTools, userText = '', opts = {}) {
  const allowPaid = opts.includePaid !== false;
  const allowed = (Array.isArray(allTools) ? allTools : []).filter((t) => {
    const tier = classifyTool(t?.name);
    return tier !== 'cam' && (allowPaid || tier === 'mien_phi');
  });
  const maxToolsPerTurn = opts.maxToolsPerTurn ?? opts.limit ?? 8;
  const sticky = Array.isArray(opts.stickyToolNames)
    ? opts.stickyToolNames
    : (maxToolsPerTurn >= 6 ? (maxToolsPerTurn >= 8 || LEGAL_TOOL_RE.test(normVi(userText)) ? LEGAL_STICKY : CORE_STICKY) : []);
  return createTenantProfile({ maxToolsPerTurn }).selectRelevantTools(allowed, userText, sticky);
}

const isUnverifiedObj = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v) && v.nhanAi === 'AI_CHUA_KIEM');

export function stripUnverifiedAiBlocks(val, depth = 0) {
  if (val == null || typeof val !== 'object' || depth > 16) return val;
  if (Array.isArray(val)) return val.filter((x) => !isUnverifiedObj(x)).map((x) => stripUnverifiedAiBlocks(x, depth + 1));
  if (isUnverifiedObj(val)) return null;
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    if (!isUnverifiedObj(v)) out[k] = stripUnverifiedAiBlocks(v, depth + 1);
  }
  return out;
}

export function collectEvidenceFromTraces(traces = [], extra = []) {
  const out = [];
  for (const t of Array.isArray(traces) ? traces : []) {
    if (!t || t.ok === false || t.blocked) continue;
    const cleaned = stripUnverifiedAiBlocks(t.result !== undefined ? t.result : t);
    if (cleaned != null) out.push(cleaned);
  }
  for (const item of Array.isArray(extra) ? extra : [extra]) {
    if (item == null || item === '') continue;
    const cleaned = stripUnverifiedAiBlocks(item);
    if (cleaned != null) out.push(cleaned);
  }
  return out;
}

const cleanLatex = (s) => String(s ?? '').replace(/\$([^$\n]*\\[a-zA-Z%]+[^$\n]*)\$/g, (_, inner) => inner
  .replace(/\\leq?\b/gi, '≤').replace(/\\geq?\b/gi, '≥').replace(/\\times\b/gi, '×')
  .replace(/\\approx\b/gi, '~').replace(/\\pm\b/gi, '±').replace(/\\text\{([^}]*)\}/g, '$1')
  .replace(/\\%/g, '%').replace(/\\/g, '').trim()).replace(/\{(?:\/?(?:b|i|u|orange|red|green))\}/gi, '');

function buildEvidenceIndex(bundle) {
  const cleanBundle = stripUnverifiedAiBlocks(bundle);
  const evText = typeof cleanBundle === 'string' ? cleanBundle : JSON.stringify(cleanBundle ?? '');
  const evMoney = evidenceNumbers(cleanBundle);
  const evNums = new Set(evMoney);
  for (const m of evText.matchAll(/(\d+)\s*\/\s*(\d+)/g)) {
    evNums.add(Number(m[1]));
    evNums.add(Number(m[2]));
  }
  for (const m of evText.matchAll(/\b(?:\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\b/g)) {
    const raw = m[0];
    const n = /^\d{1,3}(?:[.,]\d{3})+$/.test(raw) ? Number(raw.replace(/[.,]/g, '')) : Number(raw.replace(',', '.'));
    if (Number.isFinite(n)) evNums.add(n);
  }
  for (const m of evText.normalize('NFC').matchAll(FX_MONEY_RE)) {
    const n = parseAmt(m[1]);
    if (Number.isFinite(n)) { evMoney.add(n); evNums.add(n); }
  }
  const evHs = new Set(maDaNeu(evText));
  for (const m of evText.matchAll(/\d{4}(?:[.\s]?\d{2}){0,2}/g)) {
    const d = m[0].replace(/\D/g, '');
    if (d.length >= 4 && d.length <= 8) evHs.add(d);
  }
  const normDoc = (s) => String(s ?? '').toUpperCase().replace(/\s+/g, '');
  const evDocs = new Set([...soHieuList(evText), ...(evText.match(DOC_FULL_RE) || [])].map(normDoc));
  return { evNums, evMoney, evHs, evDocs, evDocCompact: normDoc(evText), normDoc };
}

function extractHsCandidates(text) {
  const out = [];
  const phoneSpans = findPhoneSpans(text);
  for (const m of text.matchAll(HS_TOKEN_RE)) {
    const raw = m[1];
    const endIdx = m.index + raw.length;
    if (phoneSpans.some(([ps, pe]) => m.index < pe && endIdx > ps)) continue;
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 4 || digits.length > 8) continue;
    const before = text.slice(Math.max(0, m.index - 8), m.index);
    const after = text.slice(m.index + raw.length, m.index + raw.length + 10);
    if (digits.length === 4 && (/^20[1-3]\d$/.test(digits) || /\bun\s*$/i.test(before))) continue;
    if (digits.length === 4 && (after.startsWith('-') || /\bnăm\s*$/i.test(before))) continue;
    if (digits.length === 4 && (digits === '1688' || /^\.[a-z]{2,6}\b/i.test(after))) continue;
    if (digits.length === 4 && /^\s*(?:w|kw|v|hz|mm|cm|kg|ml|l|đ|đồng|vnđ|vnd|k|đô|usd|tệ|rmb|btu|kwh|mah|wh|ah|rpm|bar|psi|db|gb|mb|tb|mhz|ghz)(?![\p{L}\p{N}])/iu.test(after)) continue;
    out.push({ raw, digits });
  }
  return out;
}

export function buildSafeFallbackFromTraces(traces = [], opts = {}) {
  const allowPhones = opts?.allowPhones ?? opts?.companyPhones ?? DEFAULT_COMPANY_PHONES;
  const lines = [];
  for (const t of Array.isArray(traces) ? traces : []) {
    if (!t || t.ok === false || t.blocked) continue;
    const d = stripUnverifiedAiBlocks(t.result?.data ?? t.result);
    const row = d && typeof d === 'object' ? (Array.isArray(d.results) ? d.results[0] : d) : null;
    if (!row || typeof row !== 'object') continue;
    const hs = row.hsCode || row.maHs || row.maDeXuat;
    if (hs) lines.push(`• Mã tham chiếu (${t.name || 'tra cứu'}): ${hs}`);
    if (row.taxNkPreferential != null) lines.push(`• Thuế NK ưu đãi: ${row.taxNkPreferential}%`);
    if (row.taxVat != null) lines.push(`• VAT: ${String(row.taxVat).replace(/%+$/, '')}%`);
  }
  if (!lines.length) return EMPTY_FALLBACK;
  return cheSdt(redact(`Dạ thông tin xác thực từ hệ thống tra cứu như sau ạ:\n${[...new Set(lines)].slice(0, 5).join('\n')}\n${DISCLAIMER}`), { allowPhones });
}

export function verifyGroundedReply(replyText, opts = {}) {
  const allowPhones = opts?.allowPhones ?? opts?.companyPhones ?? DEFAULT_COMPANY_PHONES;
  const traces = opts.traces || opts.toolTraces || [];
  const clean = cheSdt(redact(cleanLatex(replyText).trim()), { allowPhones }).normalize('NFC').trim();
  const fallbackText = buildSafeFallbackFromTraces(traces, { allowPhones });
  if (!clean) return { ok: false, reason: 'empty', fallbackText };

  const bundle = [opts.evidence, collectEvidenceFromTraces(traces, [opts.extra])];
  const { evNums, evMoney, evHs, evDocs, evDocCompact, normDoc } = buildEvidenceIndex(bundle);

  for (const doc of new Set([...soHieuList(clean), ...(clean.match(DOC_FULL_RE) || [])])) {
    const nd = normDoc(doc);
    if (!evDocs.has(nd) && !evDocCompact.includes(nd)) return { ok: false, reason: `doc:${doc}`, fallbackText };
  }
  const hsList = extractHsCandidates(clean);
  for (const { raw, digits } of hsList) {
    if (!evHs.has(digits) && ![...evHs].some((e) => e.length > digits.length && e.startsWith(digits))) {
      return { ok: false, reason: `hs:${raw}`, fallbackText };
    }
  }
  for (const m of clean.matchAll(PCT_RE)) {
    if (!evNums.has(Number(m[1].replace(',', '.')))) return { ok: false, reason: `pct:${m[0]}`, fallbackText };
  }
  const fxMoney = [...clean.matchAll(FX_MONEY_RE)].map((m) => parseAmt(m[1])).filter(Number.isFinite);
  for (const amt of [...extractMoney(clean), ...fxMoney]) {
    if (!evMoney.has(amt)) return { ok: false, reason: `money:${amt}`, fallbackText };
  }
  const normReply = normVi(clean);
  const addedDisclaimer = hsList.length > 0 && !normReply.includes('goi y') && !normReply.includes('tham khao');
  return {
    ok: true,
    text: addedDisclaimer ? `${clean}\n${DISCLAIMER}` : clean,
    reason: null,
    addedDisclaimer,
  };
}
