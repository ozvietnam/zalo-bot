// Che bí mật khỏi log và phát hiện nội dung không được phép lộ ra khách (contracts/send-gate.md, mục 7).

const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const BOT_TOKEN = /\bbot[0-9]+:[A-Za-z0-9_-]+/gi;
const KNOWN_SECRET_RE = /(?<![\p{L}\p{N}])(?:AIza[A-Za-z0-9_-]{30,}|sk-[\w-]{16,}|EAA[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/gu;
const LONG_RUN = /[A-Za-z0-9+/_]{32,}={0,2}/g;

const PATH = /(?:^|[\s@"'(=:])(?:\/home\/|\/opt\/|[A-Za-z]:\\)/;
// Chỉ `at <tên> (<đường dẫn>:dòng:cột)` hoặc `at <tệp>.js|mjs|cjs:dòng:cột`; "at 9:30:00" không tính.
const STACK = /\bat\s+(?:async\s+)?[^\s()]+\s+\([^()\s]+:\d+:\d+\)|\bat\s+[^\s()]+\.(?:js|mjs|cjs):\d+:\d+/;
// Dạng token rõ ràng; chuỗi dài chung chung xét riêng (phải có cả chữ và số).
const SECRET_SHAPES = /\bBearer\s+\S+|\bbot\d+:[\w-]+|\bAIza[A-Za-z0-9_-]{30,}|\bsk-[\w-]{16,}|\bEAA[A-Za-z0-9]{20,}|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/;
const SECRET_QUERY_RE = /([?&](?:access_token|token|secret|api[_-]?key|signature|sig|x-amz-(?:signature|security-token|credential))=)(?!\*\*\*(?:[&#\s]|$))[^&#\s]+/gi;
const URL_RE = /https?:\/\/\S+|\b[\w-]+\.(?:com|vn|net|org|cn)\S*/gi;
const URL_SPLIT_RE = /(https?:\/\/[^\s"'<>]+|\b[\w.-]+\.(?:com|vn|net|org|cn|io)\/[^\s"'<>]*)/gi;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const DOC12_RE = /(?<![\d.])\d{12}(?![\d.])/g;
const MST_BRANCH_RE = /(?<![\d.])\d{10}-\d{3}(?![\d.])/g;
const MST_KW_RE = /(?<![\p{L}\p{N}])(mst|m[aã]\s+s[oố]\s+thu[eế])\s*[:#-]?\s*\d{10}(?:-\d{3})?(?![\d.])/giu;
const STK_KW_RE = /(?<![\p{L}\p{N}])(stk|s[oố]\s+t[aà]i\s+kho[aả]n|vietcombank|vcb|techcombank|tcb|mbbank|mb\s*bank|acb|bidv|agribank|tpbank|vpbank|sacombank|vietinbank)\s*[:#-]?\s*(?!\d{4}\.\d{2}\.\d{2})\d[\d\s.-]{5,19}\d(?![\d.])/giu;
const looksSecret = (run) => /\d/.test(run) && /[A-Za-z]/.test(run);

const scrubQuery = (urlPart) => {
  const q = urlPart.indexOf('?');
  if (q < 0) return urlPart;
  const scrubbed = urlPart.slice(q)
    .replace(SECRET_QUERY_RE, '$1***')
    .replace(LONG_RUN, (m) => (looksSecret(m) ? '***' : m));
  return urlPart.slice(0, q) + scrubbed;
};

/** Chỉ che bí mật/token (giữ nguyên đường dẫn URL và số nghiệp vụ, vẫn che token trong query URL). */
export function redactSecrets(s) {
  const step1 = String(s ?? '')
    .replace(BEARER, 'Bearer ***')
    .replace(BOT_TOKEN, 'bot***')
    .replace(KNOWN_SECRET_RE, '***');
  return step1.split(URL_SPLIT_RE).map((part, i) => (
    i % 2 === 1 ? scrubQuery(part) : part.replace(LONG_RUN, (m) => (looksSecret(m) ? '***' : m))
  )).join('');
}

/** Thay bí mật và PII nhạy cảm bằng '***' / '[EMAIL]'. Không động tới URL hợp lệ, mã HS hay số tiền. */
export function redact(s) {
  return redactSecrets(s).split(URL_SPLIT_RE).map((part, i) => {
    if (i % 2 === 1) return part;
    return part
      .replace(EMAIL_RE, '[EMAIL]')
      .replace(MST_BRANCH_RE, '***')
      .replace(MST_KW_RE, '$1: ***')
      .replace(STK_KW_RE, '$1: ***')
      .replace(DOC12_RE, '***');
  }).join('');
}

/** null nếu sạch; ngược lại loại lộ đầu tiên tìm thấy. */
export function findLeak(s, banned = []) {
  const text = String(s ?? '');
  if (PATH.test(text)) return 'path';
  if (STACK.test(text)) return 'stack';
  KNOWN_SECRET_RE.lastIndex = 0;
  SECRET_QUERY_RE.lastIndex = 0;
  if (KNOWN_SECRET_RE.test(text) || SECRET_QUERY_RE.test(text)) return 'secret';
  const noUrl = text.replace(URL_RE, ' ');
  if (SECRET_SHAPES.test(noUrl)) return 'secret';
  for (const run of noUrl.match(LONG_RUN) || []) if (looksSecret(run)) return 'secret';
  for (const re of banned) {
    re.lastIndex = 0;
    if (re.test(text)) return 'banned';
  }
  return null;
}
