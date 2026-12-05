// Che bí mật khỏi log và phát hiện nội dung không được phép lộ ra khách (contracts/send-gate.md, mục 7).
import { timKhoangStk } from './sanitizer.js';

const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const BOT_TOKEN = /\bbot[0-9]+:[A-Za-z0-9_-]+/gi;
const KNOWN_SECRET_RE = /(?<![\p{L}\p{N}])(?:AIza[A-Za-z0-9_-]{30,}|sk-[\w-]{16,}|EAA[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/gu;
const LONG_RUN = /[A-Za-z0-9+/_]{32,}={0,2}/g;

const PATH = /(?:^|[\s@"'(=:])(?:\/home\/|\/opt\/|[A-Za-z]:\\)/;
// Chỉ `at <tên> (<đường dẫn>:dòng:cột)` hoặc `at <tệp>.js|mjs|cjs:dòng:cột`; "at 9:30:00" không tính.
const STACK = /\bat\s+(?:async\s+)?[^\s()]+\s+\([^()\s]+:\d+:\d+\)|\bat\s+[^\s()]+\.(?:js|mjs|cjs):\d+:\d+/;
// Dạng token rõ ràng; chuỗi dài chung chung xét riêng (phải có cả chữ và số).
const SECRET_SHAPES = /\bBearer\s+\S+|\bbot\d+:[\w-]+|\bAIza[A-Za-z0-9_-]{30,}|\bsk-[\w-]{16,}|\bEAA[A-Za-z0-9]{20,}|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/;
const SECRET_QUERY_RE = /([?&#](?:access_token|token|secret|api[_-]?key|signature|sig|x-amz-(?:signature|security-token|credential))=)(?!\*\*\*(?:[&#\s]|$))[^&#\s]+/gi;
const URL_RE = /https?:\/\/[^\s"'<>]+|(?<![@\p{L}\p{N}._-])[\w.-]+\.(?:com|vn|net|org|cn|io)\S*/giu;
const URL_SPLIT_RE = /(https?:\/\/[^\s"'<>]+|(?<![@\p{L}\p{N}._-])[\w.-]+\.(?:com|vn|net|org|cn|io)\/[^\s"'<>]*)/giu;
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const UUID_SPLIT_RE = /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b)/gi;

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const DOC_KW_RE = /(?<![\p{L}\p{N}])(cccd|cmnd|c[aă]n\s*c[uư][oớ]c(?:\s*c[oô]ng\s*d[aâ]n)?|[đd][iị]nh\s*danh(?:\s*c[aá]\s*nh[aâ]n)?)(?:\s+(?:c[uủ]a|s[oố]|l[aà]|kh[aá]ch)){0,2}\s*[:#-]?\s*(?:\d[\s.-]*){8,11}\d(?![\p{L}\d]|\.\d)/giu;
const CCCD_SPACED_RE = /(?<![\p{L}\d.])0\d{2}[\s.-]\d{3}[\s.-]\d{3}[\s.-]\d{3}(?![\p{L}\d]|\.\d)(?!\s*(?:đ|vn[dđ]|đồng|usd|t[eệ]|rmb|kg|g|mg|mm|cm|m|km|w|kw|v|kv|a|hz|l[ií]t|ml|cbm|m3|t[aấ]n|c[aá]i|chi[eế]c|b[oộ]|%)(?![\p{L}\p{N}]))/giu;
const DOC12_RE = /(?<![\p{L}\d.])\d{12}(?![\p{L}\d]|\.\d)/gu;
const MST_BRANCH_RE = /(?<![\d.])\d{10}-\d{3}(?![\d]|\.\d)/g;
const MST_KW_RE = /(?<![\p{L}\p{N}])(mst|m[aã]\s+s[oố]\s+thu[eế])(?:(?:\s+|[:#-]\s*)(?:c[uủ]a|b[eê]n|c[oô]ng\s*ty|cty|doanh\s*nghi[eệ]p|dn|[đd][oơ]n\s*v[iị]|l[aà]|em|m[iì]nh|kh[aá]ch)){0,3}\s*[:#-]?\s*\d{10}(?:-\d{3})?(?![\d]|\.\d)/giu;
const CUSTOMS_DOC_CTX_RE = /(?:t[oờơ]\s*khai|m[aã]\s*hs|hs\s*code|nh[oó]m\s*hs|m[aã]\s*h[aà]ng)(?:\s*tk)?\s*[:#-]?\s*$/iu;

const looksSecret = (run) => /\d/.test(run) && /[A-Za-z]/.test(run);
const hasMatch = (re, s) => { re.lastIndex = 0; return re.test(s); };
const isCustomsCtx = (str, offset) => CUSTOMS_DOC_CTX_RE.test(str.slice(Math.max(0, offset - 32), offset));

const scrubQuery = (urlPart) => {
  const q = urlPart.search(/[?#]/);
  if (q < 0) return urlPart;
  const scrubbed = urlPart.slice(q)
    .replace(SECRET_QUERY_RE, '$1***')
    .replace(LONG_RUN, (m) => (looksSecret(m) ? '***' : m));
  return urlPart.slice(0, q) + scrubbed;
};

function maskStkSpans(seg) {
  const spans = timKhoangStk(seg);
  if (!spans.length) return seg;
  let out = '';
  let cur = 0;
  for (const [s, e] of spans) {
    out += seg.slice(cur, s) + '***';
    cur = e;
  }
  return out + seg.slice(cur);
}

function redactSeg(part, { preserveCustomsDoc = false, maskSpacedOnly = false, includeMstStk = false } = {}) {
  return part.split(UUID_SPLIT_RE).map((seg, i) => {
    if (i % 2 === 1) return seg;
    let out = seg
      .replace(EMAIL_RE, '[EMAIL]')
      .replace(DOC_KW_RE, '$1: ***')
      .replace(CCCD_SPACED_RE, (m, offset, str) => (preserveCustomsDoc && isCustomsCtx(str, offset) ? m : '***'));
    if (!maskSpacedOnly) {
      out = out.replace(DOC12_RE, (m, offset, str) => (preserveCustomsDoc && isCustomsCtx(str, offset) ? m : '***'));
    }
    if (includeMstStk) {
      out = maskStkSpans(out.replace(MST_KW_RE, '$1: ***').replace(MST_BRANCH_RE, '***'));
    }
    return out;
  }).join('');
}

/** Chỉ che bí mật/token (giữ nguyên đường dẫn URL và số nghiệp vụ, vẫn che token trong query/fragment URL). */
export function redactSecrets(s) {
  const step1 = String(s ?? '')
    .replace(BEARER, 'Bearer ***')
    .replace(BOT_TOKEN, 'bot***')
    .replace(KNOWN_SECRET_RE, '***');
  return step1.split(URL_SPLIT_RE).map((part, i) => (
    i % 2 === 1 ? scrubQuery(part) : part.replace(LONG_RUN, (m) => (looksSecret(m) ? '***' : m))
  )).join('');
}

/** Che Email và CCCD/CMND ngoài URL/UUID (dùng cho anonymizer / an-danh; có thể giữ `tờ khai tk <12 số>`). */
export function redactIdentity(s, { preserveCustomsDoc = false, maskSpacedOnly = false } = {}) {
  return String(s ?? '').split(URL_SPLIT_RE).map((part, i) => (
    i % 2 === 1 ? part : redactSeg(part, { preserveCustomsDoc, maskSpacedOnly, includeMstStk: false })
  )).join('');
}

/** Thay bí mật và PII nhạy cảm bằng '***' / '[EMAIL]'. Không động tới URL hợp lệ, UUID, mã HS hay số tiền. */
export function redact(s) {
  return redactSecrets(s).split(URL_SPLIT_RE).map((part, i) => (
    i % 2 === 1 ? part : redactSeg(part, { preserveCustomsDoc: false, maskSpacedOnly: false, includeMstStk: true })
  )).join('');
}

/** null nếu sạch; ngược lại loại lộ đầu tiên tìm thấy. */
export function findLeak(s, banned = []) {
  const text = String(s ?? '');
  if (PATH.test(text)) return 'path';
  if (STACK.test(text)) return 'stack';
  if (hasMatch(KNOWN_SECRET_RE, text) || hasMatch(SECRET_QUERY_RE, text)) return 'secret';
  const noUrl = text.replace(URL_RE, ' ');
  if (SECRET_SHAPES.test(noUrl)) return 'secret';
  for (const run of noUrl.match(LONG_RUN) || []) if (looksSecret(run)) return 'secret';
  for (const re of banned) {
    re.lastIndex = 0;
    if (re.test(text)) return 'banned';
  }
  const piiText = noUrl.replace(UUID_RE, ' ');
  if (
    hasMatch(EMAIL_RE, piiText)
    || hasMatch(DOC_KW_RE, piiText)
    || hasMatch(CCCD_SPACED_RE, piiText)
    || hasMatch(DOC12_RE, piiText)
    || hasMatch(MST_BRANCH_RE, piiText)
    || hasMatch(MST_KW_RE, piiText)
    || timKhoangStk(piiText).length > 0
  ) {
    return 'pii';
  }
  return null;
}
