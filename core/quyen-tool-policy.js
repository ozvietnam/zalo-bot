// core/quyen-tool-policy.js — Phân loại 32 công cụ Cổng OZ, làm sạch schema Gemini, lọc AI_CHUA_KIEM & chống bịa (Spec 009 + 022).
import { createTenantProfile } from './export-tenant-adapter.js';
import { normVi, extractMoney } from './text.js';
import { evidenceNumbers } from './gate-decide.js';
import { redact } from './redact.js';
import { cheSdt, findPhoneSpans, DEFAULT_COMPANY_PHONES } from './sdt.js';
import { soHieuList } from '../packs/hs/input.js';
import { maDaNeu } from '../packs/hs/brain.js';
import { BRANDS, SHTT_ITEMS } from '../packs/cskh/router.js';

export const TOOL_TIERS = Object.freeze(Object.fromEntries([
  ...['tim_ma_hs', 'tra_thue', 'tra_thu_tuc_nhap_khau', 'tra_cay_hs', 'tra_chu_giai', 'tra_tien_le', 'tra_hieu_luc_van_ban', 'tra_y_kien_wco', 'tra_thong_tin_nhap_khau', 'so_tay_questions', 'soat_to_khai', 'tra_ket_qua_lam_ro_shtt', 'tra_cap_ma_de_nham', 'tra_truong_khai_chuong', 'hoi_phap_luat', 'nhan_dien_thuong_hieu'].map((n) => [n, 'mien_phi']),
  ...['gui_phan_hoi', 'bao_loi', 'yeu_cau_dat_qua_oz', 'yeu_cau_chuyen_gia_oz', 'xem_tai_khoan', 'bo_sung_du_kien', 'ket_qua_phan_loai', 'ket_qua_soat'].map((n) => [n, 'cam']),
  ...['phan_loai_hs', 'sinh_mo_ta_khai_bao', 'kiem_tra_shtt', 'kiem_tra_shtt_anh', 'nhan_dien_shtt_san_pham', 'kiem_ma_to_khai', 'soan_ho_so_giai_trinh', 'dinh_danh_hang'].map((n) => [n, 'tinh_diem']),
]));
const GEMINI_TYPES = new Set(['STRING', 'NUMBER', 'INTEGER', 'BOOLEAN', 'ARRAY', 'OBJECT']), CORE_STICKY = ['tim_ma_hs', 'tra_thue', 'tra_thu_tuc_nhap_khau'], LEGAL_STICKY = [...CORE_STICKY, 'tra_chu_giai', 'tra_hieu_luc_van_ban'];
const LEGAL_TOOL_RE = /\b(chu giai|hieu luc|van ban|nghi dinh|thong tu|quyet dinh|qcvn|luat|ktcl|ktcn|tien kiem|hau kiem|tach|gop|nhom \d{4}|cas|hoa chat|phap ly|de nham|nham ma|phan biet)\b|\d{1,4}\/\d{4}/, DOC_FULL_RE = /(?<![\p{L}\d/])\d{1,5}\/[0-9]{4}\/[A-ZĐƠƯĂÂÊÔa-zđơưăâêô0-9-]+(?![\p{L}\d/])/gu;
const HS_SEP = String.raw`[^\S\n]{0,4}[-–—\u2212./:;|_,+~][^\S\n]{0,4}`, HS_BODY = String.raw`\d{4}(?:[^\S\n]{0,6}(?:[-–—\u2212./:_|+~]|,(?=[^\S\n]{0,6}\d{4}(?!\d)))[^\S\n]{0,6}\d{4}|(?:\r?\n[^\S\n]{0,4}(?=\d{2}[.-]\d{2}|00(?!\d))|(?:[^\S\n]{0,6}[-–—\u2212./:_|+~][^\S\n]{0,6}|[^\S\n]{1,6}|[^\S\n]{0,6}[;,][^\S\n]{0,6}(?=\d{2}(?!\d)))?)\d{2}(?:(?:\r?\n[^\S\n]{0,4}(?=00(?!\d))|[^\S\n]{0,6}[-–—\u2212./:_|+~][^\S\n]{0,6}|[^\S\n]{1,6}|[^\S\n]{0,6}[;,][^\S\n]{0,6}(?=\d{2}(?!\d)))?\d{2}){0,2})?|\d{2}(?:${HS_SEP}(?:\d{6}|\d{4}${HS_SEP}\d{2}|\d{2}${HS_SEP}\d{4})|(?:${HS_SEP}\d{2}){2,4}|(?:[^\S\n]{1,6}\d{2}){2,4})|\d{3}(?:${HS_SEP}|[^\S\n]{1,6})\d{3}(?:${HS_SEP}|[^\S\n]{1,6})\d{2}|\d{3}(?:${HS_SEP}|[^\S\n]{1,6})\d{2}(?:${HS_SEP}|[^\S\n]{1,6})\d{3}`;
const HS_TOKEN_RE = new RegExp(String.raw`(?<![\d/]|(?:\d[.,–—\u2212:_+~-]))(${HS_BODY})(?![\d/]|(?:[.,–—\u2212:_+~-]\d))`, 'g');
const HS_KW_RE = /\b(?:ma(?:\s+so)?(?:\s+hs)?|hs(?:\s*code)?|nhom(?!\s+(?:san\s+pham|hang|may|thiet\s+bi|do|khach)\b)|phan\s+nhom)\b/g, HS_CTX_END_RE = /\b(?:ngay|(?:ap\s+dung|hieu\s+luc|ke)\s+tu|tu\s+ngay|(?<!^\s*)tu|truoc|sau|den|moc|ap\s+dung|hieu\s+luc|gio(?:\s+lam(?:\s+viec)?)?|mo\s+cua|dong\s+cua)\s*$/;
const PCT_RE = /(\d+(?:[.,]\d+)?)\s*(?:%|(?:phần\s*trăm|phan\s*tram)(?![\p{L}\p{N}]))/giu;
const FX_MONEY_RE = /(?<![\p{N}.,])(?:(?:€|£|₩|(?<![\p{L}\p{N}])(?:eur|euro|usd|gbp|cny|rmb|ndt|jpy|krw|chf|vnd|vnđ|aud|cad|sgd|hkd|thb|twd|myr|aed)(?![\p{L}]))\s*(\d+(?:[.,]\d+)*)|(\d+(?:[.,]\d+)*)\s*(?:€|£|₩|eur|euro|cny|ndt|bảng(?!(?:\s+(?:giá|mã|thuế|biểu|tra|số|kê|chi\s*tiết|tóm\s*tắt|tổng\s*hợp|phân\s*loại|mô\s*tả|danh\s*mục|hướng\s*dẫn|quy\s*định|tiêu\s*chuẩn|thông\s*số|so\s*sánh|đối\s*chiếu|kết\s*quả|phụ\s*lục|mạch|điều\s*khiển|hiệu|excel|tính|điểm|tên|chỉ\s*dẫn|quảng\s*cáo|điện\s*tử|nhựa|gỗ|kính|đen|trắng|từ|ghim|vẽ|tin|lương|cân\s*đối|báo\s*cáo|phân\s*bổ|khấu\s*hao|dự\s*toán))(?![\p{L}\p{N}]))|gbp|jpy|yên|won|krw|đô|usd|tệ|rmb|chf|aud|cad|sgd|hkd|thb|twd|myr|aed))(?![\p{L}\p{N}])/giu;
const PCT_STRIP_RE = /(?<![\p{L}\p{N}/])\d{1,5}\/(?:19|20)\d{2}(?:\/[A-ZĐƠƯĂÂÊÔa-zđơưăâêô0-9-]+)?(?![\p{L}\p{N}])|(?<![\p{L}\p{N}/])\d{1,5}\/[A-ZĐƠƯĂÂÊÔa-zđơưăâêô][A-ZĐƠƯĂÂÊÔa-zđơưăâêô0-9-]*(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?:(?:19|20)\d{2}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.](?:19|20)\d{2})(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?:QCVN|TCVN|ISO|IEC|UN)\s*[-:]?\s*\d+(?:[.:/-]\d+)*(?:\/[A-ZĐa-zđ0-9-]+)?(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?:Nhóm|Phân\s*nhóm|Mã(?:\s*HS)?|HS)\s*\d{4,10}(?:[.-]\d{2}){0,3}(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])\d+(?:[.,]\d+)?(?:\s*[/~x×*-]\s*\d+(?:[.,]\d+)?)*\s*(?:mm|cm|dm|m|km|mg|g|kg|ml|l|lít|m3|cbm|w|kw|v|kv|hz|mah|wh|kwh|btu|rpm|bar|psi|db|gb|mb|tb|ah|vah|vdc|vac|ma|a|va|kva|mhz|ghz|khz|pa|kpa|mpa|nm|kj|kcal|lm|lux|dpi|gsm)(?![\p{L}\p{N}])|\b\d+(?:[.,]\d+)?(?:(?:\s*[x×]\s*|\s*(?<!\*)\*(?!\*)\s*)\d+(?:[.,]\d+)?)+(?!\s*%|[.,]\d)\b|(?<![\p{L}\p{N}])(?:hiệu\s*lực|áp\s*dụng|từ|đến|ngày|mốc|kể\s*từ|trước|sau|hạn|đợt|kỳ|tháng)(?:\s+(?:từ|ngày|tháng)){0,2}\s+\d{1,2}\/(?:\d{4}|\d{1,2}(?:\/\d{2,4})?)(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?:áp(?:\s+dụng)?|ap(?:\s+dung)?)\s+(?:thuế\s+)?(?:vat|gtgt)\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?![\p{L}\p{N}])|(?<![\p{L}\p{N}/])(?<!\b(?:tỷ\s*lệ|tỉ\s*lệ|ti\s*le|ty\s*le|vat|gtgt|thuế|thue|tax\w*|suất|suat|mức|muc)(?:\s*[:=]\s*|\s+))(?:0?[1-9]|[12]\d|3[01])\/(?:0?[1-9]|1[0-2])(?:\/(?:\d{2}|\d{4}))?(?![\p{L}\p{N}/%])|(?<![\p{L}\p{N}])(?:(?<!\d\s*)Đ\.|Điều|Khoản|Điểm|Mục|Chương|Phụ\s+lục|Bậc|Lần|Cấp|Ô(?:\s+số)?)\s*(?:[IVX]+\.)?\d+(?:\.\d+)*/giu;
const INTERNAL_TERMS_RE = /\bchua_dong_y\b|\bvuot_han_muc\b|cho\s+khoa\s+nay\b|(?:dieu\s+khoan|ban)\s+thu\s+nghiem|\bchua\s+dong\s+y\b[\s\S]{0,80}\b(?:dieu\s+khoan|thu\s+nghiem|cong\s+oz)|\bm\d+-\d{4}(?:-\d+)?\b|dau\s+moi\s+oz|\[(?!(?:qcvn|tcvn|iso|iec|astm|jis|en|un|bs|din|ul|ce|fcc|nd|tt|nq|qd|qh|cv|pl|so|tb|luat)-(?:\d|(?:cp|btc|bct|bkhcn|byt|bgtvt|bxd|ttg|nhnn|tchq|hq|btttt|btnmt|bnn|bldtbxh)\b))[a-z][a-z0-9]*(?:-[a-z0-9]+)+\]|\([^()]*(?:khong\s+goi\s+[a-z]+_[a-z0-9_]+|luon\s+neu\s+ro\b)[^()]*\)/;
export const hasInternalTerms = (s) => INTERNAL_TERMS_RE.test(normVi(String(s ?? '').replace(/\\+[nrt]/gi, ' ')));
export const SAFE_ACCOUNT_MSG = 'Công cụ này cần tài khoản OZ — liên hệ quản trị bot để cấu hình.';
const parseAmt = (raw) => { const p = String(raw).split(/[.,]/); return p.length === 1 ? Number(raw) : (p.at(-1).length === 3 ? Number(p.join('')) : Number(`${p.slice(0, -1).join('')}.${p.at(-1)}`)); };
const CTRL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, INV_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u034F\u061C\u115F\u1160\u180B-\u180F\u2800\u3164\uFE00-\uFE0E\uFFA0\u{E0020}-\u{E007F}\u{E0100}-\u{E01EF}]|(?<![\u2190-\u2BFF\u{1F000}-\u{1FAFF}])\uFE0F/gu, normCtrl = (s) => String(s ?? '').replace(INV_RE, '').replace(/(?<=[<\/])[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+(?=[a-zA-Z!?\/])/g, '').replace(CTRL_RE, ' ');
const HTML_EL_SRC = '(?:input|button|details|dialog|select|option|textarea|video|audio|track|iframe|script|style|form|fieldset|ol|ul|li|img|marquee|div|span|body|html|head|meta|link|table|tr|td|th|h[1-6]|pre|code|label|p|a|b)', HTML_BOOL_SRC = '(?:open|autofocus|disabled|checked|readonly|required|multiple|controls|autoplay|loop|muted|hidden|defer|async|novalidate|ismap|reversed|selected|inert|popover)', HTML_TAG_RE = new RegExp(String.raw`<\/?\s*(?:script|style|iframe|svg|object|embed)\b|<\s*\/\s*[a-zA-Z][a-zA-Z0-9_:-]*\s*>|<(?:!|\?|\s*${HTML_EL_SRC}(?:(?:\/+|[\s/]+)[a-zA-Z_:][\w:.-]*\s*=|\s+${HTML_BOOL_SRC}\b)|[a-zA-Z][a-zA-Z0-9_:-]*(?:\/+[a-zA-Z_:][\w:.-]*\s*=|[\s/]+[a-zA-Z_:][\w:.-]*\s*=)|\s+[a-zA-Z][a-zA-Z0-9_:-]*\s+(?:on[a-z]+|src|href|style|class|id|title|action|formaction|data-[\w-]+|value|type|name)\s*=)`, 'i'), VOID_BLK_RE = /^(?:div|span|img|svg|script|style|iframe|object|embed|marquee|details|button|input|form|body|html|head|meta)$/i, HTML_EL_RE = new RegExp(`^${HTML_EL_SRC}$`, 'i'), HTML_BOOL_RE = new RegExp(`^${HTML_BOOL_SRC}$`, 'i'), HTML_OPEN_ATTR_RE = new RegExp(String.raw`^(?:\/+|\s+(?:${HTML_BOOL_SRC}\s+)*)[a-zA-Z_:][\w:.-]*\s*=`, 'i'), HTML_OPEN_BOOL_RE = new RegExp(String.raw`^\s+${HTML_BOOL_SRC}\b`, 'i'), HTML_UNCLOSED_RE = new RegExp(String.raw`<\s*(?:(?:script|style)\b|${HTML_EL_SRC}\s+${HTML_BOOL_SRC}\b|[a-zA-Z][a-zA-Z0-9_:-]*(?:\/+[a-zA-Z_:][\w:.-]*\s*=|[\s/]+[a-zA-Z_:][\w:.-]*\s*=)|\s+[a-zA-Z][a-zA-Z0-9_:-]*\s+(?:on[a-z]+|src|href|style|class|id|title|action|formaction|data-[\w-]+|value|type|name)\s*=)[\s\S]*$`, 'i'), isSpaceHtmlTag = (inTag, pre, post) => { const m1 = /^\s+([a-zA-Z][a-zA-Z0-9_:-]*)\s+$/.exec(inTag); if (m1) return VOID_BLK_RE.test(m1[1]) || !(/[\p{L}\p{N})]\s$/u.test(pre) && /^\s[\p{L}\p{N}(]/u.test(post)); const m2 = /^\s+([a-zA-Z][a-zA-Z0-9_:-]*)$/.exec(inTag); if (m2) return VOID_BLK_RE.test(m2[1]) || !(/[\p{L}\p{N})]\s$/u.test(pre) && /^\s[\p{L}\p{N}(]/u.test(post)); const tm = /^\s+([a-zA-Z][a-zA-Z0-9_:-]*)(?:\/+|\s+)([\s\S]*)$/.exec(inTag); if (!tm || /^=/.test(tm[2])) return false; if (/^(?:on[a-z]+|src|href|style|class|id|title|action|formaction|data-[\w-]+|value|type|name)\s*=/i.test(tm[2]) || (HTML_EL_RE.test(tm[1]) && /^[\s/]*[a-zA-Z_:][\w:.-]*\s*=/.test(tm[2]))) return true; const ws = inTag.trim().split(/\s+/); return ws.length >= 2 && ws.every((w) => /^[a-zA-Z0-9_:-]+$/.test(w)) && HTML_EL_RE.test(ws[0]) && ws.slice(1).some((w) => HTML_BOOL_RE.test(w)); };
const hasHtmlTag = (s) => { if (!s.includes('<')) return false; if (HTML_TAG_RE.test(s)) return true; const lastGt = s.lastIndexOf('>'), noQ = {}; for (let i = 0; (i = s.indexOf('<', i)) !== -1 && i < lastGt; i++) { if (!/^<\s*[a-zA-Z!?/]/.test(s.slice(i, i + 16))) continue; let j = i + 1, q = '', end = -1; while (j <= lastGt) { const c = s[j]; if (q) { if (c === '\\') { j += 2; continue; } if (c === q) q = ''; } else if (c === '"' || c === "'") { if (noQ[c]) break; q = c; } else if (c === '>') { end = j; break; } else if (c === '<') break; j++; } if (q && j > lastGt) noQ[q] = 1; if (end === -1) continue; if (!/\s/.test(s[i + 1])) return true; if (isSpaceHtmlTag(s.slice(i + 1, end), s.slice(Math.max(0, i - 4), i), s.slice(end + 1, end + 5))) return true; } return false; };
const stripTags = (s) => { if (!s.includes('<')) return s; let o = '', i = 0, n = s.length; const lastGt = s.lastIndexOf('>'), noQ = {}; while (i < n) { const p = s.indexOf('<', i); if (p === -1) { o += s.slice(i); break; } o += s.slice(i, p); if (s.startsWith('<!--', p)) { const ce = s.indexOf('-->', p + 4); if (ce === -1) break; o += ' '; i = ce + 3; continue; } if (p < lastGt && /^<\/?\s*(?:script|style)(?:\s|>|\/|$)|^<\/?[a-zA-Z!?]/i.test(s.slice(p, p + 12))) { let j = p + 1, q = '', end = -1; while (j <= lastGt) { const c = s[j]; if (q) { if (c === '\\') { j += 2; continue; } if (c === q) q = ''; } else if (c === '"' || c === "'") { if (noQ[c]) break; q = c; } else if (c === '>') { end = j; break; } else if (c === '<') break; j++; } if (q && j > lastGt) noQ[q] = 1; if (end === -1 && /^<\s*(?:script|style)(?:\s|>|\/)/i.test(s.slice(p, p + 12))) end = s.indexOf('>', p + 1); if (end !== -1) { const head = s.slice(p, Math.min(end + 1, p + 12)); o += /^<script(?:\s|>|\/)/i.test(head) ? '\u0000' : (/^<\/\s*script(?:\s|>|\/)/i.test(head) ? '\u0001' : (/^<style(?:\s|>|\/)/i.test(head) ? '\u0002' : (/^<\/\s*style(?:\s|>|\/)/i.test(head) ? '\u0003' : ' '))); i = end + 1; continue; } } o += '<'; i = p + 1; } return o; };
export const stripAngleAndCtrl = (s) => { let o = normCtrl(s).replace(/!\[([^\]\n]*)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, '$1').replace(/<\s*\/\s*([a-zA-Z][a-zA-Z0-9_:-]*)\s*>/g, '</$1>').replace(/<\s*(\/?)\s*(script|style|iframe|svg|object|embed)\b/gi, '<$1$2'); const lc = new Map(); for (const m of o.matchAll(/<\/([a-zA-Z][a-zA-Z0-9_:-]*)>/g)) lc.set(m[1].toLowerCase(), m.index); o = o.replace(/<\s+([a-zA-Z][a-zA-Z0-9_:-]*)/g, (m, t, off, str) => { if ((lc.get(t.toLowerCase()) ?? -1) > off) return `<${t}`; const rest = str.slice(off + m.length, off + m.length + 200), lt = rest.indexOf('<'), gt = rest.indexOf('>'); if (gt === -1 || (lt !== -1 && lt < gt)) { const seg = lt === -1 ? rest : rest.slice(0, lt); return (HTML_OPEN_ATTR_RE.test(seg) || (HTML_EL_RE.test(t) && HTML_OPEN_BOOL_RE.test(seg))) ? `<${t}` : m; } return isSpaceHtmlTag(` ${t}${rest.slice(0, gt)}`, str.slice(Math.max(0, off - 4), off), rest.slice(gt + 1, gt + 5)) ? `<${t}` : m; }); for (let i = 0; i < 64; i++) { const n = stripTags(o).replace(/\u0000[^\u0000\u0001]*\u0001|\u0002[^\u0002\u0003]*\u0003/g, ' '); if (n === o) break; o = n; } for (const [a, b] of [['\u0000', '\u0001'], ['\u0002', '\u0003']]) { const i0 = o.indexOf(a), i1 = o.lastIndexOf(b); if (i0 !== -1) o = i1 > i0 ? `${o.slice(0, i0)} ${o.slice(i1 + 1)}` : o.slice(0, i0); } return o.replace(/[\u0000-\u0003]/g, '').replace(HTML_UNCLOSED_RE, '').replace(/<\s*=(?!=)/g, '≤').replace(/>\s*=(?!=)/g, '≥').replace(/<(?!(?:\s*\d)|(?:(?<=[\p{L}\p{N})]\s+<)(?=\s+[\p{L}\p{N}(]))|(?<=[\p{L}\p{N})]<)(?=[\p{L}\p{N}(]))/gu, '').replace(/>(?!(?:\s*\d)|(?:(?<=[\p{L}\p{N})]\s+>|[\p{L}\p{N})]\s+<\s+[\p{L}\p{N}(]+>)(?=\s+[\p{L}\p{N}(])))/gu, '').replace(/[^\S\n]{2,}/g, ' ').trim(); };
const cleanFbStr = (s) => stripAngleAndCtrl(String(s ?? '').replace(/\\+[nrt]+/g, ' ').replace(/\s*\r?\n\s*/g, ' ').replace(/(?:!\s*)?\[([^\]\n]*)\]\(\s*(?:(?:https?|ftp|javascript|data|vbscript|file|mailto):|(?:\/\/|www\.)|[a-z0-9-]+(?:\.[a-z0-9-]+)*(?:\.[a-z]{2,12})(?:[/?#]|(?=\s*\))))(?:[^()\n]|\([^()\n]*\))*\)/gi, '$1').replace(/(?:https?|ftp):\/\/[^\s)<>"'\]]+|(?:javascript|data|vbscript|file|mailto):\S+|(?<![\p{L}\p{N}:/])(?:\/\/[^\s)<>"'\]]+|www\.[^\s)<>"'\]]+)|(?<![\p{L}\p{N}.@_-])[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(?:com|vn|net|org|cn|io|co|info|biz|me|xyz|top|cc|shop|online|site|app|dev)\b(?:[/?#][^\s)<>"'\]]*)?/giu, '[URL]'));
const DISCLAIMER = '(Mã HS là gợi ý tham khảo, anh/chị đối chiếu thực tế khi khai báo nhé ạ.)', EMPTY_FALLBACK = 'Dạ em chưa có đủ dữ liệu tra cứu xác thực từ hệ thống cho câu này ạ. Anh/chị nhắn thêm thông tin hàng hoặc để em chuyển chuyên viên OZ hỗ trợ trực tiếp nhé.';
export const classifyTool = (name) => TOOL_TIERS[String(name ?? '').trim()] ?? 'tinh_diem';
export function sanitizeGeminiSchema(schema, depth = 0, root = schema) {
  if (!schema || typeof schema !== 'object' || depth > 8) return { type: 'OBJECT', properties: {} };
  if (typeof schema.$ref === 'string' && schema.$ref.startsWith('#/') && root) {
    const t = schema.$ref.slice(2).split('/').reduce((a, k) => a?.[k], root);
    if (t && typeof t === 'object') return sanitizeGeminiSchema({ ...t, ...(schema.description ? { description: schema.description } : {}) }, depth + 1, root);
  }
  const rawType = Array.isArray(schema.type) ? schema.type.find((x) => x && x !== 'null') : schema.type;
  if (!rawType && Array.isArray(schema.anyOf || schema.oneOf)) {
    const b = (schema.anyOf || schema.oneOf).find((x) => x && (x.$ref || (x.type && x.type !== 'null')));
    if (b) return sanitizeGeminiSchema({ ...b, ...(schema.description && !b.description ? { description: schema.description } : {}) }, depth + 1, root);
  }
  const upper = String(rawType || (schema.properties ? 'OBJECT' : schema.items ? 'ARRAY' : 'STRING')).toUpperCase();
  const type = GEMINI_TYPES.has(upper) ? upper : 'STRING';
  const out = { type };
  if (typeof schema.description === 'string' && schema.description.trim()) out.description = schema.description.trim().slice(0, 300);
  if (Array.isArray(schema.enum) && type === 'STRING') out.enum = schema.enum.map(String).slice(0, 32);
  if (type === 'ARRAY') out.items = sanitizeGeminiSchema(schema.items || { type: 'STRING' }, depth + 1, root);
  if (type === 'OBJECT') {
    const props = {};
    for (const [k, v] of Object.entries(schema.properties || {})) if (v && typeof v === 'object') props[k] = sanitizeGeminiSchema(v, depth + 1, root);
    out.properties = props;
    if (Array.isArray(schema.required)) { const req = schema.required.filter((k) => Object.prototype.hasOwnProperty.call(props, k)); if (req.length) out.required = req; }
  }
  return out;
}

export function selectAgentTools(allTools, userText = '', opts = {}) {
  const allowPaid = opts.includePaid !== false;
  const allowed = (Array.isArray(allTools) ? allTools : []).filter((t) => { const tier = classifyTool(t?.name); return tier !== 'cam' && (allowPaid || tier === 'mien_phi'); });
  const maxToolsPerTurn = opts.maxToolsPerTurn ?? opts.limit ?? 6;
  const sticky = Array.isArray(opts.stickyToolNames) ? opts.stickyToolNames : (maxToolsPerTurn >= 6 && LEGAL_TOOL_RE.test(normVi(userText)) ? (maxToolsPerTurn >= 7 ? LEGAL_STICKY : [...CORE_STICKY, 'tra_hieu_luc_van_ban', 'hoi_phap_luat']) : (maxToolsPerTurn >= 6 ? CORE_STICKY : []));
  return createTenantProfile({ maxToolsPerTurn }).selectRelevantTools(allowed, userText, sticky, { hasImage: opts.hasImage, activeJobResultTool: opts.activeJobResultTool });
}

const isUnverifiedObj = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v) && v.nhanAi === 'AI_CHUA_KIEM');
export function stripUnverifiedAiBlocks(val, depth = 0) {
  if (val == null || typeof val !== 'object' || depth > 16) return val;
  if (Array.isArray(val)) return val.filter((x) => !isUnverifiedObj(x)).map((x) => stripUnverifiedAiBlocks(x, depth + 1));
  if (isUnverifiedObj(val)) return null;
  const out = {};
  for (const [k, v] of Object.entries(val)) if (!isUnverifiedObj(v)) out[k] = stripUnverifiedAiBlocks(v, depth + 1);
  return out;
}
export function collectEvidenceFromTraces(traces = [], extra = []) {
  const raw = [...(Array.isArray(traces) ? traces : []).filter((t) => t && t.ok !== false && !t.blocked).map((t) => (t.result !== undefined ? t.result : t)), ...(Array.isArray(extra) ? extra : [extra]).filter((x) => x != null && x !== '')];
  return raw.map((x) => stripUnverifiedAiBlocks(x)).filter((x) => x != null);
}
const cleanLatex = (s) => String(s ?? '').replace(/!\[([^\]\n]*)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, '$1').replace(/\$([^$\n]*\\[a-zA-Z%]+[^$\n]*)\$/g, (_, inner) => inner.replace(/\\leq?\b/gi, '≤').replace(/\\geq?\b/gi, '≥').replace(/\\times\b/gi, '×').replace(/\\approx\b/gi, '~').replace(/\\pm\b/gi, '±').replace(/\\text\{([^}]*)\}/g, '$1').replace(/\\%/g, '%').replace(/\\/g, '').trim()).replace(/\{(?:\/?(?:b|i|u|orange|red|green))\}/gi, '').replace(/(?<=^|[\s([{"'“‘:;,—–-])(\*{2,3})(?!\s|\*)([^*\n]*?[^\s*])\1(?=[\s)\]}"'”’.,;:!?—–-]|$)/g, '$2');

function buildEvidenceIndex(bundle) {
  const cleanBundle = stripUnverifiedAiBlocks(bundle), evText = typeof cleanBundle === 'string' ? cleanBundle : JSON.stringify(cleanBundle ?? '');
  const evMoney = evidenceNumbers(cleanBundle), evNums = new Set(evMoney);
  for (const m of evText.matchAll(/(?:vat|gtgt|tax\w*|thu[eế]\w*|su[aấ]t)['"]?\s*[:=]?\s*['"]?(\d+)\s*\/\s*(\d+)/giu)) { if (/(?:áp(?:\s+dụng)?|ap(?:\s+dung)?|từ|tu|đến|den|ngày|ngay|mốc|moc|hiệu\s*lực)\s+(?:thuế\s+)?$/iu.test(evText.slice(Math.max(0, m.index - 28), m.index)) || (Number(m[1]) <= 2 && Number(m[2]) <= 12)) continue; for (const v of [Number(m[1]), Number(m[2])]) if (v < 1000) evNums.add(v); }
  const pctSrc = evText.replace(PCT_STRIP_RE, ' ');
  for (const m of pctSrc.matchAll(/\b(?:\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\b/g)) {
    const n = /^\d{1,3}(?:[.,]\d{3})+$/.test(m[0]) ? Number(m[0].replace(/[.,]/g, '')) : Number(m[0].replace(',', '.'));
    if (Number.isFinite(n) && (n < 1000 || /^\s*%/.test(pctSrc.slice(m.index + m[0].length, m.index + m[0].length + 4)))) evNums.add(n);
  }
  for (const m of evText.normalize('NFC').matchAll(FX_MONEY_RE)) { const n = parseAmt(m[1] ?? m[2]); if (Number.isFinite(n)) { evMoney.add(n); evNums.add(n); } }
  const evHs = new Set(maDaNeu(evText));
  for (const m of evText.matchAll(new RegExp(HS_BODY, 'g'))) { const d = m[0].replace(/\D/g, ''); if (d.length >= 4 && d.length <= 10) evHs.add(d); }
  const normDoc = (s) => String(s ?? '').toUpperCase().replace(/\s+/g, '');
  const evDocs = new Set([...soHieuList(evText), ...(evText.match(DOC_FULL_RE) || [])].map(normDoc));
  return { evNums, evMoney, evHs, evDocs, evDocCompact: normDoc(evText), normDoc };
}

function extractHsCandidates(text) {
  const out = [], phoneSpans = findPhoneSpans(text);
  for (const m of text.matchAll(HS_TOKEN_RE)) {
    const raw = m[1], endIdx = m.index + raw.length;
    if (phoneSpans.some(([ps, pe]) => m.index < pe && endIdx > ps)) continue;
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 4 || digits.length > 10) continue;
    const before = text.slice(Math.max(0, m.index - 96), m.index), after = text.slice(endIdx, endIdx + 16), nb = normVi(before.split(/[.!?\n;]/).pop()), kms = [...nb.matchAll(HS_KW_RE)], tail = kms.length ? nb.slice(kms.at(-1).index + kms.at(-1)[0].length) : '', hasHsBefore = kms.length > 0 && !/\d{4}(?!\s*\*{2,6})|\d{2}[./:-]\d{2}/.test(tail) && !HS_CTX_END_RE.test(tail);
    if ((/^\d{2}:\d{2}\s*[-–—\u2212]\s*\d{2}(?::\d{2})?$/.test(raw) && !hasHsBefore) || (/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(raw) && !hasHsBefore) || (/^(?:0?[1-9]|[12]\d|3[01])([./-])(?:0?[1-9]|1[0-2])\1(?:\d{2}|(?:19|20)\d{2})$/.test(raw) && !hasHsBefore) || (digits.length === 4 && (((!hasHsBefore || /^\s*\*{2,6}\s*\d{4}(?!\d)/.test(after)) && /^0[235789]\d{2}$/.test(digits) && /^\s*\*{2,6}\s*\d{3,4}(?!\d)/.test(after)) || (!hasHsBefore && (/(?:^|\D)(?:0[35789]\d|02\d{1,2})\s*\*{2,6}\s*$/.test(before) || /(?:^|\D)0[35789]\d{2}\s*\*{2,6}\s*$/.test(before))))) || /^20[1-3]\d(?=[-–—]|\s*:\s|$|,\s*20[1-3]\d$)/.test(raw) || /^\d{4}\s*\/\s*(?:19|20)\d{2}/.test(raw) || /^(?:19|20)\d{2}[-–—./:](?:0[1-9]|1[0-2])[-–—./:](?:0[1-9]|[12]\d|3[01])$/.test(raw) || /\b(?:iso|iec|tcvn|qcvn|astm|jis|en)\s*[-:]?\s*$/i.test(before) || (digits.length === 4 && /\bun\s*$/i.test(before))) continue;
    if ((/^\d{4}\s*\|\s*\d{4}$/.test(raw) && !hasHsBefore && /^\s*\|.*\|\s*$/.test(text.slice(text.lastIndexOf('\n', m.index) + 1, text.indexOf('\n', endIdx) === -1 ? text.length : text.indexOf('\n', endIdx)))) || (digits.length === 4 && (/^[-–—]/.test(after) || /\bnăm\s*$/i.test(before) || digits === '1688' || /^\.[a-z]{2,6}\b/i.test(after)))) continue;
    if (digits.length <= 6 && /^\d+(?:[.,]\d{1,2})?$/.test(raw) && (!/^\d{4}\.\d{2}$/.test(raw) || !/^\s*mah(?![\p{L}\p{N}])/iu.test(after)) && /^\s*(?:w|kw|v|kv|hz|mm|cm|kg|ml|l|đ|đồng|vnđ|vnd|k|đô|usd|tệ|rmb|€|eur|euro|cny|ndt|bảng|gbp|jpy|yên|won|krw|aed|twd|myr|chf|aud|cad|sgd|hkd|thb|btu|kwh|mah|wh|ah|rpm|bar|psi|db|gb|mb|tb|mhz|ghz)(?![\p{L}\p{N}])/iu.test(after)) continue;
    out.push({ raw, digits });
  }
  return out;
}

const GENERIC_Q_TOK = new Set('la va cho cua cac loai khac bang co khong tu ve em anh chi ma hs thue giup nhap khau may thiet bi dung cu hang san pham do trung quoc tinh sao muon mun nhe nha bao gia giay phep chung nhan lo bo phan dien cam tay hoat dong xuat ban quy dinh kiem tra chat luong muc duoc kem roi rieng theo voi hoac nay khi neu vay hoi xem can oi gi nao the moi cu to nho lon sau truoc trong ngoai thi nhung nhieu cung nhu de qua qa test oz quyen nghi dinh thong tu luat quyet nam 2024 2025 2026 chinh ngach chung xuat xu ap dung hien phat sinh biet ben minh shop ho tro tu van'.split(' '));
const FX_TAIL_NO = String.raw`(?!\s+(?:vay|qua(?!\s+ngan\s+hang)|lam|that|hai|nhat|hon)\b)(?!\s+(?:hom\s+nay\s+)?(?:hoi|rat|kha|cuc|qua)?\s*(?:cao|dat|mac|chat)\b)(?!(?<=\bbao\s+gia\s+(?:\d+(?:[.,]\d+)?\s*)?te\s+hom\s+nay)[^\n]{0,25}\b(?:giup|ho)\b)(?!(?<=\bbao\s+gia\s+(?:\d+(?:[.,]\d+)?\s*)?te)\s+hom\s+nay[^\n]{0,25}\b(?:giup|ho)\b)(?![^\n]{0,25}\b(?:(?:sao|qua)\s+(?:vay|the(?!\s+nao)|a|nhi|nhe|nha)|(?:vay|the(?!\s+nao)|sao)\s+(?:shop|em|ad|anh|chi|oz|ban|a|nhi|nhe|nha)|(?:vay|the(?!\s+nao)|sao)(?=[?!.\s]*$))\b)`, TE_TODAY_FX = String.raw`(?<!\b(?:danh\s+gia|dich\s+vu|chat\s+luong|thai\s+do|giao\s+hang|mang|app|cao|dat|mac|cham|kem|xau|qua|rat|kha|hoi|sao)\s+)te\s+hom\s+nay${FX_TAIL_NO}`, GIA_TE_FX = String.raw`(?<!\bdanh\s+)gia\s+(?:\d+(?:[.,]\d+)?\s*)?te${FX_TAIL_NO}`;
const Q_TE_TODAY_RE = new RegExp(String.raw`\b${TE_TODAY_FX}\b`, 'g'), Q_GIA_TE_RE = new RegExp(String.raw`\b${GIA_TE_FX}\b`, 'g'), BANK_NEG_W = String.raw`(?:khong(?:\s+(?:muon|dung))?|chang|cha|dung(?:\s+co)?|chua|tranh|ne|khoi|mien)`, BANK_NEG = String.raw`${BANK_NEG_W}\s+(?:(?:can|thong|he|phai|di|chuyen|tien)\s+){0,3}(?:(?:qua(?:\s+(?:tai\s+khoan|chuyen\s+khoan))?|chuyen\s+khoan(?:\s+qua)?(?:\s+tai\s+khoan)?)\s+)?(?:ngan\s+hang|bank)`, FX_CTX_RE = new RegExp(String.raw`\b(?:t[iy]\s+gia|ngoai\s+te|rmb|cny|ndt|nhan\s+dan\s+te|doi\s+tien|quy\s+doi|usd|vnd|chuyen\s+tien|tu\s+do|\d+\s*te|(?:doi|mua|ban|nap)\s+te|${TE_TODAY_FX}|${GIA_TE_FX})\b`);
export const qTokens = (s, rawAll = false) => { const nv = normVi(String(s ?? '').replace(/\bcho\s+đến\b/giu, 'cho_toi').replace(/(?<![\p{L}\p{N}])chợ\s+đen(?![\p{L}\p{N}])/giu, 'chodens')).replace(/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*%/g, (_, n) => `${n.replace(/[.,]/g, '_')}pct`).replace(/\bc\s*\/\s*o\b/g, 'co_xuat_xu').replace(/\b(?:mau|form)\s+e\b/g, 'form_e').replace(/\bdong\s+go\b/g, 'dong_go').replace(/(?<![\d/])(\d{1,4})\/(20\d{2})(?![\d]|\/\d)/g, '$1_$2').replace(/\bti\s+gia\b/g, 'ty gia').replace(/(?<!\bty\s+gia\s+)\bcho\s+den(?=\s+hom\s+nay\b)/g, 'cho_toi').replace(new RegExp(String.raw`\b(?:${BANK_NEG}|ngoai\s+ngan\s+hang)\b`, 'g'), '$& ngoai_ngan_hang'); const a = nv.replace(/\bcho\s+den(?!\s+(?:nay|khi|luc|ngay|thang|nam|het|bay\s+gio|gio|hien\s+nay|hien\s+tai|cuoi|dau|thoi\s+diem|\d))\b/g, 'chodens').replace(/\bnhan dan te\b/g, 'rmb_te').replace(/\b(?:doi|mua|ban|nap)\s+te\b/g, 'rmb_te').replace(Q_TE_TODAY_RE, 'rmb_te').replace(Q_GIA_TE_RE, 'gia_rmb rmb_te').replace(/\b\d+(?:[.,]\d+)?\s*te\b/g, 'rmb_te').replace(/\b(?:rmb|cny|ndt)\b/g, '$& rmb_te').split(/[^a-z0-9_]+/).filter((w) => w.length >= 2); if (rawAll) return new Set(a); const f = a.filter((w) => !GENERIC_Q_TOK.has(w)); return new Set(f.length ? f : a); };
const DEEP_RANK = { phan_loai_hs: 0, tra_thue: 1, tra_thu_tuc_nhap_khau: 2, tra_thong_tin_nhap_khau: 3 }, RESIDUAL_DESC_RE = /^[-–\s]*(?:loai khac|other)[.\s]*$/;
const ANCHOR_Q_TOK = new Set('spo2 rf ems acfta cbpg shtt msds un3480 un3481 vnaccs bdo butanediol attp ktcl ktcn gacc lcl thc cfs cic chodens rmb rmb_te gia_rmb cny ndt ngoai_ngan_hang 1688 taobao co_xuat_xu form_e dong_go 8pct 10pct 5pct'.split(' '));
const OFF_TOPIC_RULES = [
  [/\b(?:c\/o|acfta)\b/, /\b(?:c\/o|co\s+mau|mau\s+e|form\s*e|acfta|thu\s+(?:ba|3)|(?:3|ba)\s+ben|hong\s*kong|singapore|third\s*party|ngoai\s+quan|quy\s+tac\s+xuat\s+xu|uu\s+dai\s+thue|duc\b[^\n]{0,30}\bqua\s+trung\s+quoc)\b/], [/\b(?:rf|ems)\b/, /\b(?:massage|mat\s*xa|rf|ems|nang\s+co|tham\s+my|cham\s+soc\s+da|lam\s+dep|spa|9019)\b/],
  [/\bvan-phong\b|\b08:00[–-]17:30\b/, /\b(?:van\s+phong|dia\s+chi|gio\s+lam|lam\s+viec|may\s+gio|mo\s+cua|dong\s+cua|chi\s+nhanh|kho(?:\s+oz)?|truc\s+24|lien\s+he|hotline|o\s+dau|thu\s*(?:may|[2-7]|bay)|chu\s+nhat|ghe\s+trao\s+doi)\b/], [/\b(?:thiet-bi-y-te-loai-b|spo2)\b/, /\b(?:spo2|oxy|nhiet\s+ke|thiet\s+bi\s+y\s+te|tbyt|loai\s+b|9018|chuong\s+90|so\s+y\s+te|cong\s+bo\s+tieu\s+chuan)\b/],
  [/\bmay\s+khoan\b/, /\b(?:khoan|van\s+vit|dung\s+cu|8467|8507|tach\s+ma|gop\s+ma|pin\s+roi|sac\s+du\s+phong)\b/], [/\b(?:pin-lithium|un3480|un3481|qcvn\s*101)\b|\bpin\s+lithium\b/, /\b(?:pin|battery|8507|8467|un\s*3480|un\s*3481|un\s*38\.3|class\s*9|msds|qcvn\s*101|sac\s+du\s+phong|ac\s+quy)\b/],
  [/\b(?:thanh-toan-chinh-ngach-vnd-usd|vnd\/usd)\b/, new RegExp(String.raw`\b(?:doi\s+tien|quy\s+doi|rmb|cny|ndt|nhan\s+dan\s+te|(?:doi|mua|ban|nap)\s+te|${TE_TODAY_FX}|${GIA_TE_FX}|tien\s+te|\d+\s*te|t[iy]\s+gia|chodens|cho\s+den(?!\s+(?:nay|khi|luc|ngay|thang|nam|het|bay\s+gio|gio|hom\s+nay|hien\s+nay|hien\s+tai|cuoi|dau|thoi\s+diem|\d))|ngoai\s+te|ngoai\s+ngan\s+hang|${BANK_NEG}|(?:doi|chuyen|quy\s+doi)\s+(?:tien\s+)?coc|(?:thanh\s+toan|chuyen\s+tien|coc)\b[^\n]{0,25}\b(?:rmb|cny|ndt|(?<!(?:quoc|kinh|thuc|y|tinh|hau|co|tap|uu)\s+)te\b(?!\s+(?:vay|qua|lam|that|hai|nhat|hon))|ngoai\s+te|vnd|usd|(?<!quoc\s+te\s+)tu\s+do|chodens|cho\s+den(?!\s+(?:nay|khi|luc|ngay|thang|nam|het|bay\s+gio|gio|hom\s+nay|hien\s+nay|hien\s+tai|cuoi|dau|thoi\s+diem|\d))|ngoai\s+ngan\s+hang|${BANK_NEG})|(?:vnd|usd)\b[^\n]{0,20}\b(?:rmb|cny|ndt|(?<!(?:quoc|kinh|thuc|y|tinh|hau|co|tap|uu)\s+)te\b(?!\s+(?:vay|qua|lam|that|hai|nhat|hon))|doi|quy\s+doi|(?<!quoc\s+te\s+)tu\s+do))\b`)], [/\bloc-xuong-1688\b|\bloc\s+xuong\b[^\n]{0,30}\b1688\b/, /\b(?:1688|loc\s+xuong|tim\s+xuong|xuong\s+uy\s+tin|dau\s+trau|tham\s+nien|huan\s+chuong|kim\s+cuong|vuong\s+mien|mua\s+lai)\b/],
  [/\battp-nd46-2026\b|\b46\/2026\/nd-cp\b/, /\b(?:attp|an\s+toan\s+thuc\s+pham|thuc\s+pham|46\/2026|15\/2018|09\/2026|15\/2026|tu\s+cong\s+bo|kiem\s+tra\s+nha\s+nuoc|tam\s+ngung)\b/], [/\bcuoc-van-chuyen\b|\bduong\s+bo\b[^\n]{0,40}\bduong\s+bien\b/, /\b(?:cuoc|van\s+chuyen|duong\s+bo|duong\s+bien|kg|m3|cbm|khoi|bao\s+gia|don\s+gia|toi\s+thieu|dat\s+the|mac\s+qua|cao\s+the|re\s+hon|lcl|revenue\s*ton|167)\b/],
  [/\bkhoa-hoc-1-1\b|\bkhoa\s+(?:hoc|dao\s+tao)\b[^\n]{0,30}\b1-1\b/, /\b(?:khoa\s+hoc|dao\s+tao|hoc\s+phi|hoc\s+phan|1-1|1\s+kem\s+1|vnaccs|thuc\s+chien|day\s+xnk)\b/], [/\bdong-go-bao-hiem\b|\bdong\s+go\b[^\n]{0,50}\bbao\s+hiem\b/, /\b(?:dong\s+go|de\s+vo|bao\s+hiem|gia\s+co|thuy\s+tinh|gom\s+su|gia\s+tri\s+cao|be\s+vo|vo\s+hang|40hc|20gp|cont|qua\s+kho|flat\s*rack|open\s*top|mooc\s*lun|20fr|40fr|234|258)\b/],
  [/\bkhieu-nai\b|\bkhieu\s+nai\b[^\n]{0,30}\bmop\s+vo\b/, /\b(?:khieu\s+nai|mop\s+vo|thieu\s+kien|hu\s+hong|boi\s+thuong|mat\s+hang|den\s+bu|hong\s+hang|24h|48h|24-48h)\b/], [/\bnhap-hang-moi\b|\bnhap\s+hang\s+trung\s+quoc\b[^\n]{0,30}\b(?:nguoi\s+moi|3\s+buoc)\b/, /\b(?:nguoi\s+moi|moi\s+tap|moi\s+nhap|bat\s+dau|lo\s+trinh|chua\s+biet|buon\s+hang|nhap\s+tu\s+dau)\b/],
  [/\buy-thac-nhap-khau\b|\b5\s+buoc\b[^\n]{0,30}\buy\s+thac\b/, /\b(?:uy\s+thac|tim\s+nguon|5\s+buoc|hoa\s+don\s+(?:vat|do)|phi\s+uy\s+thac|rfq|dat\s+(?:lam|hang|xuong|oem|gia\s+cong)|gia\s+cong|xuong)\b/], [/\b(?:shtt-oem-2026|shtt-cbpg|186\/2026\/nd-cp)\b/, new RegExp(String.raw`\b(?:shtt|so\s+huu\s+tri\s+tue|cbpg|chong\s+ban\s+pha\s+gia|nhan\s+hieu|thuong\s+hieu|gia\s+mao|(?:hang|do|${SHTT_ITEMS}|${BRANDS})\s+gia(?!\s*(?:(?![^\n]{0,45}\b(?:${BRANDS}|nhai|fake|rep|replica|sieu\s+cap)\b)(?:\d+(?:[.,]\d+)?(?:\s*(?:k|tr|trieu|ty|ti|d|dong|vnd|usd|rmb|cny|ndt))?|(?:duoi|tu|khoang|tam|hon|tren|toi|den|gan|chua|bang)\s+(?:\d+(?:[.,]\d+)?(?:\s*(?:k|tr|trieu|ty|ti|d|dong|vnd|usd|rmb|cny|ndt))?|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|tram|nghin|ngan|trieu|ty|ti))\b|(?:dung|cong|dinh|re|tot|cao|thap|si|le|ban|mua|nhap|von|niem|goc|xuong|tri|thanh|ca|bao|mem|hop|uu|da|co|long|go|may|tre|dong|kim|ngoc|su|gach|vay|vest|coi|nhung|ni|dat|mac|sao|nhieu|hoi|the|chat|nhi|a|em|shop)\b))|(?:hang|do|loai|${SHTT_ITEMS}|${BRANDS})(?:\s+(?!gia\b|nhai\b|khong\s+(?:gia|nhai))[a-z0-9-]+){0,3}\s+nhai|(?:${SHTT_ITEMS})(?:\s+(?!gia\b|nhai\b|khong\s+(?:gia|nhai))[a-z0-9-]+){0,3}\s+gia\s+(?:${BRANDS})|nhap\s+hang\s+nhai|hang_gia_shtt|gia\s+nhai|fake|replica|uy\s+quyen|gacc|186\/2026|99\/2013|54\/2014|06\/2026|phi\s+mau\s+dich|logo|oem)\b`)], [/\b(?:hoa-chat-tien-chat-2026|113\/2017\/nd-cp|28\/2026\/nd-cp)\b/, /\b(?:hoa\s+chat|tien\s+chat|butanediol|bdo|113\/2017|26\/2026|28\/2026|cas|chuong\s*(?:28|29)|axit|dung\s+moi)\b/],
  [/\b(?:tri-gia-hq-lcl|167\/2025\/nd-cp|39\/2015\/tt-btc)\b/, /\b(?:invoice|hoa\s+don|under[\s-]*invoice|khai\s+thap|gia\s+mua\s+that|lcl|local\s+charges?|thc|cfs|d\/o|cic|cuoc\s+am|0\s*usd|am\s+\d+\s*usd|tri\s+gia|167\/2025|39\/2015|60\/2019|tham\s+van)\b/], [/\b(?:ktcl-tien-hau-kiem|ktcn-nd37|9503|8516\.60\.90|qcvn\s*3)\b/, /\b(?:tien\s+kiem|hau\s+kiem|ktcl|ktcn|37\/2026|36\/2026|02\/2024|29\/2025|132\/2008|74\/2018|8517|wi-?fi|bkhcn|9503|do\s+choi|qcvn|8516|noi\s+chien|lo\s+nuong|hop\s+quy|kiem\s+tra\b(?!\s+(?:shtt|nhan\s+hieu|thuong\s+hieu|logo|don\s+hang|tien\s+do|van\s+don|ton\s+kho)))\b/], [/\b(?:vat-giam-8-2026|204\/2025\/qh15)\b|^(?!.*\b(?:tri-gia-hq-lcl|thiet-bi-tham-my-rf-ems)\b).*\b174\/2025\/nd-cp\b/, /\b(?:vat|gtgt|8pct|10pct|giam\s+thue|174\/2025|204\/2025|181\/2025|353\/nq|66\/2025|31\/12\/2026|2027|dieu\s+hoa|btu|cntt|thep|7214|8517\.62|ttdb|o\s+to)\b/], [/\bche-tai-nd169\b|^(?!.*\b(?:shtt-oem-2026|tri-gia-hq-lcl)\b).*\b169\/2026\/nd-cp\b/, /\b(?:che\s+tai|xu\s+phat|bi\s+phat|muc\s+phat|phat\s+tien|169\/2026|nghi\s+dinh\s+169|nd\s*169|khai\s+(?:sai|bao\s+sai|thap|gian)|doi\s+ten|chia\s+nho|ne\s+(?:thue|kiem\s+tra|giay\s+phep)|gian\s+lan|truy\s+thu|tich\s+thu|nhap\s+lau|buon\s+lau|vi\s+pham)\b/],
];
const SHTT_KEEP_RE = new RegExp(String.raw`\b(?:shtt|so\s+huu\s+tri\s+tue|gia\s+mao|noi\s+tieng|chua\s+uy\s+quyen|khong\s+uy\s+quyen|gacc|fake|replica|(?:hang|do|loai|${SHTT_ITEMS}|${BRANDS})(?:\s+(?!gia\b|nhai\b|khong\s+(?:gia|nhai))[a-z0-9-]+){0,3}\s+nhai|(?:${SHTT_ITEMS}|${BRANDS})\s+gia(?!\s*(?:(?![^\n]{0,45}\b(?:${BRANDS}|nhai|fake|rep|replica|sieu\s+cap)\b)(?:\d+(?:[.,]\d+)?(?:\s*(?:k|tr|trieu|ty|ti|d|dong|vnd|usd|rmb|cny|ndt))?|(?:duoi|tu|khoang|tam|hon|tren|toi|den|gan|chua|bang)\s+(?:\d+(?:[.,]\d+)?(?:\s*(?:k|tr|trieu|ty|ti|d|dong|vnd|usd|rmb|cny|ndt))?|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|tram|nghin|ngan|trieu|ty|ti))\b|(?:dung|cong|dinh|re|tot|cao|thap|si|le|ban|mua|nhap|von|niem|goc|xuong|tri|thanh|ca|bao|mem|hop|uu|da|co|long|go|may|tre|dong|kim|ngoc|su|gach|vay|vest|coi|nhung|ni|dat|mac|sao|nhieu|hoi|the|chat|nhi|a|em|shop)\b))|(?:${SHTT_ITEMS})(?:\s+(?!gia\b|nhai\b|khong\s+(?:gia|nhai))[a-z0-9-]+){0,3}\s+gia\s+(?:${BRANDS})|nhap\s+hang\s+nhai|gia\s+nhai|hang_gia_shtt|186\/2026|99\/2013|54\/2014|${BRANDS})\b`);
export const isOffTopicNote = (n, q) => {
  const nn = normVi(n), qq = normVi(String(q ?? '').replace(/(?<![\p{L}\p{N}])(?:hàng|đồ)\s+giá(?![\p{L}\p{N}])/giu, '_hang_gia_tien_').replace(new RegExp(String.raw`(?<![\p{L}\p{N}])(?:hàng|đồ|túi(?:\s+xách)?|ví|balo|ba\s+lô|thắt\s+lưng|kính(?:\s+(?:mắt|râm|cận|thời\s+trang))?|mắt\s+kính|giày(?:\s+(?:dép|thể\s+thao|da))?|sneaker|boot|áo(?:\s+(?:khoác|thun|sơ\s+mi))?|quần(?:\s+áo)?|đồng\s+hồ|dép|mũ|nón|phụ\s+kiện|trang\s+sức|nước\s+hoa|mỹ\s+phẩm|loa|tai\s+nghe(?:\s+[\p{L}\p{N}]+){0,2}|vali|va\s*li|son|váy|đầm|sạc\s+dự\s+phòng|pin\s+dự\s+phòng|điện\s+thoại|máy\s+sấy(?:\s+tóc)?|đồ\s+chơi|bộ(?:\s+[\p{L}\p{N}]+)?|${BRANDS})(?:\s+(?!giá\b|gia\b|nhái\b|nhai\b|không\s+(?:giả|nhái)|mua\b|bán\b|nhập\b|làm\b)[\p{L}\p{N}-]+){0,3}\s+(?:giả|nhái)(?![\p{L}\p{N}])(?!\s+(?:da|mây|tre|gỗ|đá|đồng|kim|ngọc|sứ|gạch|cổ|lông|váy|vest|cói|nhung|nỉ)(?![\p{L}\p{N}]))`, 'giu'), ' hang_gia_shtt ').replace(/\bcho\s+đến\b/giu, 'cho_toi').replace(/(?<![\p{L}\p{N}])chợ\s+đen(?![\p{L}\p{N}])/giu, 'chodens')).replace(/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*%/g, (_, x) => `${x.replace(/[.,]/g, '_')}pct`).replace(/\b(?:ko|k(?=\s+(?:qua|can|thong|he|phai|di|chuyen|co|dung|lam|muon)\b))\b/g, 'khong');
  return OFF_TOPIC_RULES.some(([nr, qr]) => nr.test(nn) && !qr.test(qq)) || (/\b(?:thanh-toan-chinh-ngach-vnd-usd|vnd\/usd)\b/.test(nn) && /\b(?<!(?:khong|chang|cha|dung|chua|tranh|ne|khoi|mien)(?:\s+(?:can|thong|he|phai|di|chuyen|tien|qua|muon|dung|co)){0,3}\s+)(?:qua(?:\s+(?:tai\s+khoan|chuyen\s+khoan))?|chuyen\s+khoan(?:\s+qua)?(?:\s+tai\s+khoan)?)\s+(?:ngan\s+hang|bank)\b/.test(qq) && !new RegExp(String.raw`\b(?:chodens|cho\s+den|ngoai\s+ngan\s+hang|${BANK_NEG}|rmb|cny|ndt|nhan\s+dan\s+te|(?:doi|mua|ban|nap)\s+te|${GIA_TE_FX}|${TE_TODAY_FX})\b`).test(qq))
    || (/\b(?:thiet-bi-y-te-loai-b|spo2)\b/.test(nn) && /\b(?:massage|mat\s*xa|rf|ems|nang\s+co|tham\s+my|cham\s+soc\s+da|lam\s+dep|spa)\b/.test(qq) && !/\b(?:spo2|loai\s+b|nhiet\s+ke|9018)\b/.test(qq))
    || (/\b(?:pin-lithium|un3480|un3481|qcvn\s*101)\b|\bpin\s+lithium\b/.test(nn) && /\bkhong(?:\s+co)?\s+pin\b/.test(qq))
    || (/\b204\/2025\/qh15\b/.test(nn) && /\b(?:invoice|khai\s+thap|gia\s+mua\s+that|cuoc\s+am|local\s+charge|truy\s+thu)\b/.test(qq) && !/\b(?:8pct|174\/2025|204\/2025|31\/12\/2026|giam\s+(?:thue\s+)?(?:gtgt|vat)|vat\s*8pct|dieu\s+hoa|cntt)\b/.test(qq)) || (/\b(?:tri-gia-hq-lcl|167\/2025\/nd-cp)\b/.test(nn) && /\b(?:c\/o|co\s+mau|mau\s+e|form\s*e|acfta|third\s*party|thu\s+(?:ba|3)|o\s+so\s+(?:7|10|13)|12\/2019|33\/2023)\b/.test(qq) && !/\b(?:under[\s-]*invoice|khai\s+thap|(?:2|hai)\s*bo\s*(?:invoice|hoa\s+don)|gia\s+mua\s+that|lcl|local\s+charges?|thc|cfs|d\/o|cic|cuoc\s+am|167\/2025|39\/2015|60\/2019)\b/.test(qq))
    || (/\b(?:shtt-oem-2026|shtt-cbpg|186\/2026\/nd-cp)\b/.test(nn) && /\b(?:(?:khong(?:\s+(?:co|in|theu|gan|dap|ep|dan|khac))?|chua(?:\s+(?:co|in|gan|theu|dap|ep|dan|khac|dinh))?|bo)\s+logo|khong(?:\s+co)?\s+(?:nhan|thuong)\s+hieu|(?:dong\s+phuc|cong\s+nhan|nhan\s+vien|doi\s+nhom|don\s+vi|team|cong\s+ty|xuong|mat\s+truoc|nguc\s+trai|sau\s+lung|phan\s+quang)[^\n]{0,30}\blogo|logo[^\n]{0,35}\b(?:rieng|cong\s+ty|don\s+vi|doi\s+nhom|team|xuong|shop|quan|lop|truong|clb|su\s+kien|qua\s+tang|quang\s+cao|noi\s+bo|noi\s+dia|mat\s+truoc|nguc\s+trai|sau\s+lung|phan\s+quang|theo\s+mau|tu\s+thiet\s+ke|custom|full|tre\s+trung|phong(?:\s+cach)?|toi\s+gian)|thuong\s+hieu\s+(?:rieng|ben\s+(?:em|minh)))\b/.test(qq) && !SHTT_KEEP_RE.test(qq));
};
const clipClean = (s, n = 320) => { if (s.length <= n) return s; const sub = s.slice(0, n), dot = sub.lastIndexOf('. '); return dot >= n * 0.45 ? sub.slice(0, dot + 1) : `${sub.replace(/\s+\S*$/, '').replace(/[.,;:\-–\s]+$/, '')}…`; };
const pickTimRow = (rows, q) => {
  if (!q) return rows[0];
  const qNorm = normVi(q), qt = qTokens(q), minScore = qt.size >= 2 ? 2 : 1;
  return rows.slice(0, 8).map((r) => {
    const desc = cleanFbStr(`${r?.nameVi || ''} ${r?.tenHang || ''} ${r?.moTa || ''} ${r?.desc || ''}`), descNorm = normVi(desc).replace(/^[-–\s]+/, '');
    if (RESIDUAL_DESC_RE.test(normVi(desc))) return { r, score: 0 };
    const rt = qTokens(desc), lead2 = descNorm.split(/[^a-z0-9]+/).filter(Boolean).slice(0, 2).join(' ');
    const headHit = qt.size >= 2 && lead2.length >= 6 && new RegExp(`(?:^|\\s)${lead2}(?:$|\\s)`).test(qNorm);
    let score = 0;
    for (const w of qt) if (rt.has(w)) score++;
    return { r, score: headHit ? Math.max(score, minScore) : score };
  }).filter((x) => x.score >= minScore).sort((a, b) => b.score - a.score)[0]?.r || null;
};

export function buildSafeFallbackFromTraces(traces = [], opts = {}) {
  const allowPhones = opts?.allowPhones ?? opts?.companyPhones ?? DEFAULT_COMPANY_PHONES;
  const valid = (Array.isArray(traces) ? traces : []).filter((t) => t && t.ok !== false && !t.blocked && !hasInternalTerms(JSON.stringify(stripUnverifiedAiBlocks(t.result ?? t))));
  const deep = valid.filter((t) => t.name !== 'tim_ma_hs').sort((a, b) => (DEEP_RANK[a.name] ?? 9) - (DEEP_RANK[b.name] ?? 9));
  const lines = [];
  for (const t of deep) {
    const d = stripUnverifiedAiBlocks(t.result?.data ?? t.result);
    const arr = Array.isArray(d?.results) ? d.results : (Array.isArray(d?.items) ? d.items : (Array.isArray(d?.entries) ? d.entries : null));
    const row = d && typeof d === 'object' ? (arr ? arr[0] : d) : null;
    if (!row || typeof row !== 'object') continue;
    const hs = cleanFbStr(row.hsCode || row.maHs || row.maDeXuat || (Array.isArray(row.correctHs) ? row.correctHs[0] : ''));
    const nk = row.taxNkPreferential ?? row.mfn, vat = row.taxVat ?? row.vat;
    const tn = cleanFbStr(t.name || 'tra cứu');
    if (hs) lines.push(`• Mã tham chiếu (${tn}): ${hs}`);
    if (nk != null && cleanFbStr(nk)) lines.push(`• Thuế NK ưu đãi: ${cleanFbStr(nk).replace(/%+$/, '')}%`);
    if (vat != null && cleanFbStr(vat)) lines.push(`• VAT: ${cleanFbStr(vat).replace(/%+$/, '')}%`);
    const gpRaw = row.giayPhep ?? d.giayPhep;
    if (Array.isArray(gpRaw) && gpRaw.length) { const gp = gpRaw.slice(0, 2).map((g) => cleanFbStr(typeof g === 'string' ? g : g?.ten || g?.name || '')).filter(Boolean).join('; '); if (gp) lines.push(`• Giấy phép/KTCL: ${gp}`); }
    const rawSt = cleanFbStr(row.trangThaiHieuLuc || row.tinhTrang || row.hieuLuc || row.trangThai), docRef = cleanFbStr(row.soHieu || row.ten), stDoc = /46\/2026/.test(docRef) && /^HET_HIEU_LUC$/i.test(rawSt) ? 'đang tạm ngưng hiệu lực' : (({ HET_HIEU_LUC: 'đã hết hiệu lực', TAM_NGUNG_HIEU_LUC: 'đang tạm ngưng hiệu lực', HET_HIEU_LUC_MOT_PHAN: 'hết hiệu lực một phần', CON_HIEU_LUC: 'còn hiệu lực', CHUA_CO_HIEU_LUC: 'chưa có hiệu lực' })[rawSt.toUpperCase()] || rawSt), thayBoi = cleanFbStr(Array.isArray(row.biThayTheBoi) && row.biThayTheBoi.length ? row.biThayTheBoi.join(', ') : row.thayThe);
    const plObj = !hs && nk == null && vat == null ? ((Array.isArray(d.dieuKhoanNguonA) && d.dieuKhoanNguonA[0]) || (Array.isArray(d.tomTatNhap) && d.tomTatNhap[0]) || null) : null;
    const plTxt = typeof plObj === 'string' ? cleanFbStr(plObj) : (plObj && typeof plObj === 'object' ? [plObj.soHieu, plObj.dieu, plObj.ten, plObj.tomTat || plObj.noiDung].map(cleanFbStr).filter(Boolean).join(' — ') : '');
    const legParts = [docRef, stDoc, row.ketLuan || row.tomTat || row.productName || row.desc, thayBoi ? `thay bằng ${thayBoi}` : ''].map(cleanFbStr).filter(Boolean);
    if (!hs && nk == null && vat == null && legParts.length) lines.push(`• Thông tin pháp lý (${tn}): ${clipClean(legParts.join(' — '), 200)}`);
    else if (plTxt) lines.push(`• Pháp luật hải quan (${tn}): ${clipClean(plTxt, 200)}`);
  }
  if (!lines.length) {
    for (const t of valid.filter((x) => x.name === 'tim_ma_hs')) {
      const d = stripUnverifiedAiBlocks(t.result?.data ?? t.result), q = String(opts?.userText || t.args?.tuKhoa || t.args?.tenHang || '').trim();
      const row = d && typeof d === 'object' ? (Array.isArray(d.results) ? pickTimRow(d.results, q) : d) : null;
      const hs = cleanFbStr(row && typeof row === 'object' ? (row.hsCode || row.maHs || row.maDeXuat || '') : ''), desc = cleanFbStr(row?.nameVi || row?.tenHang || row?.moTa || row?.desc || '');
      if (hs) lines.push(`• Mã gợi ý tìm kiếm sơ bộ (tim_ma_hs): ${hs}${desc ? ` (${clipClean(desc, 70)})` : ''}`);
    }
  }
  const qClean = opts?.userText ? cleanFbStr(opts.userText) : '', qt = qClean ? qTokens(qClean) : null;
  const kbOnly = [opts?.knowledgeNotes].flat(2).filter((x) => typeof x === 'string' && x.trim());
  const notesSrc = kbOnly.length ? kbOnly : [opts?.extraEvidence, opts?.extra].flat(2).filter((x) => typeof x === 'string' && x.trim());
  if (qt?.size && notesSrc.length) {
    let ranked = notesSrc.map((rawN, idx) => {
      const cleaned = cleanFbStr(rawN).replace(/\s*\([^()]*(?:KHÔNG\s+gọi|Luôn\s+nêu\s+rõ)[^()]*\)\.?/gi, '').trim(), note = cleanFbStr(cleaned.replace(/^\[[^\]]+\]\s*/, '')), noteNorm = normVi(cleaned);
      if (!note || hasInternalTerms(note) || isOffTopicNote(noteNorm, qClean)) return null;
      const hasGenericInQt = [...qt].some((w) => GENERIC_Q_TOK.has(w)), nt = qTokens(cleaned, hasGenericInQt), hitToks = [...qt].filter((w) => nt.has(w)), hits = hitToks.length, isAnc = (w) => ANCHOR_Q_TOK.has(w) || /^(?:\d{1,4}_20\d{2}|\d+_\d+pct)$/.test(w), minNote = (qt.size === 1 && isAnc([...qt][0])) || hitToks.some(isAnc) ? 1 : 2;
      return hits >= minNote ? { note, idx, hits, score: hits * 1.5 + Math.max(0, 4 - idx) } : null;
    }).filter(Boolean).sort((a, b) => b.score - a.score || a.idx - b.idx).slice(0, 2);
    if (ranked.length > 1 && ranked[1].hits < Math.max(2, Math.ceil(ranked[0].hits * 0.6))) ranked = [ranked[0]];
    for (const x of ranked) lines.push(`• Lưu ý pháp lý: ${clipClean(x.note, 960)}`);
  }
  if (!lines.length) return EMPTY_FALLBACK;
  const body = [...new Set(lines.map((l) => l.replace(/\s*\r?\n\s*/g, ' ').trim()).filter(Boolean))].slice(0, 5).join('\n');
  return cheSdt(redact(`Dạ thông tin xác thực từ hệ thống tra cứu như sau ạ:\n${body}${extractHsCandidates(body).length > 0 ? `\n${DISCLAIMER}` : ''}`), { allowPhones });
}

export function verifyGroundedReply(replyText, opts = {}) {
  const allowPhones = opts?.allowPhones ?? opts?.companyPhones ?? DEFAULT_COMPANY_PHONES;
  const traces = opts.traces || opts.toolTraces || [];
  const clean = normCtrl(cheSdt(redact(cleanLatex(replyText).trim()), { allowPhones }).normalize('NFC')).trim();
  const fallbackText = buildSafeFallbackFromTraces(traces, { allowPhones, userText: opts.userText, knowledgeNotes: opts.knowledgeNotes, extraEvidence: opts.extraEvidence, extra: opts.extra });
  if (!clean) return { ok: false, reason: 'empty', fallbackText };
  if (hasHtmlTag(clean)) return { ok: false, reason: 'html:tag', fallbackText };
  if (hasInternalTerms(clean)) return { ok: false, reason: 'internal:terms', fallbackText };
  const bundle = [opts.evidence, collectEvidenceFromTraces(traces, [opts.extra])];
  const { evNums, evMoney, evHs, evDocs, evDocCompact, normDoc } = buildEvidenceIndex(bundle);
  for (const doc of new Set([...soHieuList(clean), ...(clean.match(DOC_FULL_RE) || [])])) { const nd = normDoc(doc); if (!evDocs.has(nd) && !evDocCompact.includes(nd)) return { ok: false, reason: `doc:${doc}`, fallbackText }; }
  const hsList = extractHsCandidates(clean);
  for (const { raw, digits } of hsList) if (!evHs.has(digits) && ![...evHs].some((e) => e.length > digits.length && e.startsWith(digits))) return { ok: false, reason: `hs:${raw}`, fallbackText };
  for (const m of clean.matchAll(PCT_RE)) if (!evNums.has(Number(m[1].replace(',', '.'))) && !/\b[A-Za-z]\s*<\s*[A-Za-z]\s*\/\s*\d+\b[^\n%]*>\s*$/.test(clean.slice(0, m.index))) return { ok: false, reason: `pct:${m[0]}`, fallbackText };
  const fxMoney = [...clean.matchAll(FX_MONEY_RE)].map((m) => parseAmt(m[1] ?? m[2])).filter(Number.isFinite);
  for (const amt of [...extractMoney(clean), ...fxMoney]) if (!evMoney.has(amt)) return { ok: false, reason: `money:${amt}`, fallbackText };
  const normReply = normVi(clean);
  const addedDisclaimer = hsList.length > 0 && !normReply.includes('goi y') && !normReply.includes('tham khao');
  return { ok: true, text: addedDisclaimer ? `${clean}\n${DISCLAIMER}` : clean, reason: null, addedDisclaimer };
}
