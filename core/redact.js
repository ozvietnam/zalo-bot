// Che bí mật khỏi log và phát hiện nội dung không được phép lộ ra khách (contracts/send-gate.md, mục 7).
import { timKhoangStk } from './sanitizer.js';

const NOT_MASKED = String.raw`(?!(?:\\?"\*{3}\\?"|\\?'\*{3}\\?'|\*{3})(?:$|[\s"',;)\]}\[\\]))`;
const UQ_CHR = String.raw`[^\s"',;)\]}\[\\()]`;
const UQ_RUN = String.raw`(?:${UQ_CHR}|\(${UQ_CHR}*(?:\)|(?=$|[\s"',;)\]}\[\\])))+`;
const TOKEN_BODY = String.raw`${NOT_MASKED}(?:\\"(?:\\\\|[^\s"',;)\]}\[\\])+(?:\\"[^\s"',;)\]}\[\\]*)?|\\'(?:\\\\|[^\s"',;)\]}\[\\])+(?:\\'[^\s"',;)\]}\[\\]*)?|"(?:\\[^\r\n]|[^\s"',;)\]}\[\\])+(?:"[^\s"',;)\]}\[\\]*)?|'(?:\\[^\r\n]|[^\s"',;)\]}\[\\])+(?:'[^\s"',;)\]}\[\\]*)?|\[(?!(?:EMAIL|STACK|REDACTED|\*{3})\])[^\s"',;)\]}\[\\]+\](?:[^\s"',;)\]}\[\\]*)?|(?:""|''|\\?"\\?"|\\?'\\?')${UQ_RUN}|${UQ_RUN})`;
const BEARER = new RegExp(`\\bBearer(?:\\s|\\\\+[nrt])+${TOKEN_BODY}`, 'gi');
const AUTH_HEADER_RE = new RegExp(`(?:(?<![\\p{L}\\p{N}_-])|(?<=\\\\[nrt]))(authorization(?:\\\\?["'])?\\s*[:=]\\s*(?:\\\\?["'])?(?:Basic|Token|ApiKey|Digest|[A-Za-z][A-Za-z0-9_.-]{1,23})(?:\\s|\\\\+[nrt])+)${TOKEN_BODY}`, 'giu');
const DIGEST_PAIR = String.raw`[a-zA-Z_][\w-]*\s*=\s*(?:(?:"(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*')\**|[^\s"',;\r\n]+)`;
const DIGEST_AUTH_RE = new RegExp(`(?:(?<![\\p{L}\\p{N}_-])|(?<=\\\\[nrt]))(?:(authorization(?:\\\\?["'])?\\s*[:=]\\s*"Digest\\s+)(?!\\*{3}"?(?:$|[\\s,;)}]))(?:\\\\[^\\r\\n]|[^"\\\\\\r\\n])+?|(authorization(?:\\\\?["'])?\\s*[:=]\\s*'Digest\\s+)(?!\\*{3}'?(?:$|[\\s,;)}]))(?:\\\\[^\\r\\n]|[^'\\\\\\r\\n])+?|(authorization(?:\\\\?["'])?\\s*[:=]\\s*Digest\\s+)(?:\\*{3}[^,\\r\\n]*,\\s*)?${DIGEST_PAIR}(?:\\s*,\\s*${DIGEST_PAIR})*(?:\\*{3})?)`, 'giu');
const COOKIE_HEADER_RE = /(?:(?<![\p{L}\p{N}_-])|(?<=\\[nrt]))((?:set-)?cookie(?:\\?["'])?\s*:\s*)(?:(\\?")(?!\*{3}(?:\\?")?(?:$|[\s"',;)\]}]))(?=(?:\\.|[^\r\n"\\])*=)(?:\\.|[^\r\n"\\])+|(\\?')(?!\*{3}(?:\\?')?(?:$|[\s"',;)\]}]))(?=(?:\\.|[^\r\n'\\])*=)(?:\\.|[^\r\n'\\])+|(?!\s*(?:\\?["']|\*{3}(?:$|[\s"',;)\]}])))(?=[^\r\n]*=)[^\r\n]+)/giu;
const KV_ATOM = String.raw`(?:[^\s"',;)\]}{\[<>&\\]|\\["'\\](?!["'](?:$|[\s,;)\]}\[<>&]))|["'](?![\s,;)\]}\[<>&\\]|$))`;
const SECRET_KV_RE = new RegExp(`(?:(?<![\\p{L}\\p{N}_-])|(?<=\\\\[nrt]))((?:x-(?:goog-api-key|api-key|auth-token)|api[_-]?key|apikey|client[_-]?secret|access[_-]?token|refresh[_-]?token|id[_-]?token|private[_-]?key|auth[_-]?token|session(?:[_-]?(?:id|token|key))?|connect\\.sid|token|secret|password|passwd|pwd)(?:\\\\?["'])?\\s*[:=]\\s*(?:\\\\?["']){0,2})(?!\\*{3}(?:\\\\?["']){0,2}(?:$|[\\s"',;)\\]}]))(?!(?<!["'])[A-Za-z]+(?:\\.[A-Za-z]+)+(?![\\p{L}\\p{N}_-]))(?:(?=${KV_ATOM}*\\d)${KV_ATOM}{6,}|${KV_ATOM}{10,}|[A-Za-z0-9_#?-]+\\*{2,}[A-Za-z0-9_#?-]+[^\\s"',;)\\]}{\\[<>&\\\\]*|[A-Za-z0-9_#?-]+(?:\\\\?["'])?\\*{2,}[^\\s"',;)\\]}{\\[<>&\\\\]*|\\*{2,}[A-Za-z0-9_#?-]{2,}[^\\s"',;)\\]}{\\[<>&\\\\]*|\\*{4,}[^\\s"',;)\\]}{\\[<>&\\\\]*)`, 'giu');
const BOT_TOKEN = /\bbot[0-9]+:[A-Za-z0-9_-]+/gi;
const KNOWN_SECRET_RE = /(?<![\p{L}\p{N}])(?:AIza[A-Za-z0-9_-]{30,}|sk-[\w-]{16,}|xox[baprs]-[A-Za-z0-9-]{10,}|gh[pousr]_[A-Za-z0-9_]{16,}|glpat-[A-Za-z0-9_-]{12,}|EAA[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})(?![\p{L}\p{N}])/gu;
const LONG_RUN = /[A-Za-z0-9+/_]{32,}={0,2}/g;

const ENC_DELIM = '3[aAdDfF]|26|23|3[bB]|2[fF]|5[cC]|20|09';
const SYS_DIRS = 'home|opt|Users|var|etc|root';
const REL_PRE = String.raw`(?:(?<![A-Za-z0-9_])(?:\.\.?|~))?`;
const pPre = (t) => `(?:${REL_PRE}(?:\\/|%(?:25)?2[fF])(?:${SYS_DIRS})(?:\\/|\\\\|%(?:25)?(?:2[fF]|5[cC]))${t}|[A-Za-z](?::|%(?:25)?3[aA])(?:\\\\|\\/|%(?:25)?(?:5[cC]|2[fF]))${t})`;
const pRaw = (t) => `(?:${REL_PRE}(?:\\\\|%(?:25)?5[cC])(?:${SYS_DIRS})(?:\\/|\\\\|%(?:25)?(?:2[fF]|5[cC]))${t}|%(?:25)?2[fF](?:${SYS_DIRS})(?:\\/|\\\\|%(?:25)?(?:2[fF]|5[cC]))${t}|(?<!\\\\)(?:\\\\\\\\|%(?:25)?5[cC]%(?:25)?5[cC])[A-Za-z0-9_.-]+(?:\\\\|%(?:25)?5[cC])[^\\s"'(),;\\]\\\\]+${t})`;
const PATH = new RegExp(`(?:^|[\\s@"'(=:?&/;+\\[\\\\]|(?<=%(?:25)?(?:${ENC_DELIM})))${pPre('')}|${pRaw('')}|\\/(?:${SYS_DIRS})(?:\\/|\\\\|%(?:25)?(?:2[fF]|5[cC]))`);
const INTERNAL_PATH_RE = new RegExp(`(^|[\\s@"'(=:/?&;+\\[\\\\]|%(?:25)?(?:${ENC_DELIM}))${pPre('[^\\s"\'(),;\\]]*')}|${pRaw('[^\\s"\'(),;\\]]*')}|\\/(?:${SYS_DIRS})(?:\\/|\\\\|%(?:25)?(?:2[fF]|5[cC]))[^\\s"\'(),;\\]]*`, 'g');
const INTERNAL_URL_PATH_RE = new RegExp(`(?:([/@=:(?&;+\\[\\\\]|(?<=%(?:25)?(?:${ENC_DELIM})))${pPre('[^&#?\\s"\'()\\]]*')}|(?<=[A-Za-z0-9.\\]-])(\\/)(?:${SYS_DIRS})(?:\\/|\\\\|%(?:25)?(?:2[fF]|5[cC]))[^&#?\\s"\'()\\]]*|${pRaw('[^&#?\\s"\'()\\]]*')})`, 'g');
// Chỉ `at <tên> (<đường dẫn>:dòng:cột)` hoặc `at <tệp>.js|mjs|cjs:dòng:cột`; "at 9:30:00" không tính.
const STACK = /\bat\s+(?:async\s+)?(?:new\s+)?[^\s()]+(?:\s+\[[^\r\n()\]]+\])?\s+\([^()\s]+:\d+:\d+\)|\bat\s+[^\s()]+\.(?:js|mjs|cjs):\d+:\d+/g;
// Dạng token rõ ràng; chuỗi dài chung chung xét riêng (phải có cả chữ và số).
const SECRET_SHAPES = new RegExp(`${BEARER.source}|\\bbot\\d+:[\\w-]+|\\bAIza[A-Za-z0-9_-]{30,}|\\bsk-[\\w-]{16,}|\\bxox[baprs]-[A-Za-z0-9-]{10,}|\\bgh[pousr]_[A-Za-z0-9_]{16,}|\\bglpat-[A-Za-z0-9_-]{12,}|\\bEAA[A-Za-z0-9]{20,}|\\beyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}`, 'i');
const U_ = '(?:[_-]|%(?:25)?5f)';
const SECRET_QUERY_RE = new RegExp(`((?:[?&#;=/]|%(?:25)?(?:3[df]|26|23|3b|2[fF]))(?:access${U_}token|refresh${U_}?token|id${U_}?token|x-auth-token|auth${U_}?token|private${U_}?key|token|secret|client${U_}?secret|password|passwd|pwd|x-api-key|apikey|api${U_}?key|session(?:${U_}?id|${U_}?token|${U_}?key)?|cookie|connect\\.sid|sid|jwt|auth|signature|sig|x-amz-(?:signature|security-token|credential))(?:[=:]|%(?:25)?3[ad]))(?!\\*{3}(?:[&#;\\s,;"']|%(?:25)?(?:3[bf]|26|23)|$))(?:[^%&#;\\s,;"']|%(?!(?:25)?(?:3[bf]|26|23)))+`, 'gi');
const PII_QUERY_RE = new RegExp(`((?:[?&#;=/]|%(?:25)?(?:3[df]|26|23|3b|2[fF]))(?:passport(?:${U_}?(?:no|num(?:ber)?|id))?|ho${U_}?chieu|cccd|cmnd|mst|stk|account${U_}?no|tk(?=(?:[=:]|%(?:25)?3[ad])[A-Za-z]{0,4}\\d{6,}))(?:[=:]|%(?:25)?3[ad]))(?!\\*{3}(?:[&#;\\s,;"']|%(?:25)?(?:3[bf]|26|23)|$))(?:[^%&#;\\s,;"']|%(?!(?:25)?(?:3[bf]|26|23)))+`, 'gi');
const UB_ATOM = String.raw`(?:[^%?&#;\s,;"'\[\]()}\\]|%(?!(?:25)?(?:3[bf]|26|23)))`;
const URL_BEARER_RE = new RegExp(`(?:(?<![A-Za-z0-9_])|(?<=%(?:25)?(?:3[adf]|26|23|3b|2[0bcf]|09)))(Bearer(?:\\+|%(?:25)?(?:2[0b]|09))+)(?!\\*{3}(?:[?&#;\\s,;"'\\[\\])}\\\\]|%(?:25)?(?:3[bf]|26|23)|$))(?:${UB_ATOM}|\\(${UB_ATOM}*(?:\\)|(?=[?&#;\\s,;"'\\[\\]}\\\\]|%(?:25)?(?:3[bf]|26|23)|$)))+`, 'gi');
const URL_TAIL = '(?:[^\\s"\'<>,;|]|;(?!\\s))';
const URL_TLDS = 'com|vn|net|org|cn|io|co|xyz|info|biz|me|app|dev|site|online|shop|top|cc|ai|edu|gov|uk|de|jp|kr|sg|hk|tw|fr|ru|eu|ca|au|in|local|us|tv|sh|gg|ly|to|pro|tech|cloud|store|link|click|live|icu|pw|ws|asia|mobi|name|tel|int';
const URL_RE = new RegExp(`https?:\\/\\/${URL_TAIL}+|(?<![\\d.])(?:\\d{1,3}\\.){3}\\d{1,3}(?:(?::|%(?:25)?3[aA])\\d{1,5}|\\/|%(?:25)?2[fF])${URL_TAIL}*|\\[(?=[^\\]]*:)[0-9a-fA-F:.]+(?:%[a-zA-Z0-9_.-]+)?\\](?:(?::|%(?:25)?3[aA])\\d{1,5}|\\/|%(?:25)?2[fF])${URL_TAIL}*|(?<![@\\p{L}\\p{N}._-])[\\w.-]+\\.(?:${URL_TLDS})(?![\\p{L}\\p{N}_-])${URL_TAIL}*`, 'giu');
const URL_SPLIT_RE = new RegExp(`(${URL_RE.source})`, 'giu');
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const UUID_SPLIT_RE = /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b)/gi;
const SKIP_RE = new RegExp(`${URL_RE.source}|${UUID_RE.source}`, 'giu');

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const DOC_KW_RE = /(?:(?<![\p{L}\p{N}])|(?<=\\[nrt]))((?:cccd|cmnd|c[aă]n\s+c[uư][oớ]c(?:\s+c[oô]ng\s+d[aâ]n)?|[đd][iị]nh\s+danh(?:\s+c[aá]\s+nh[aâ]n)?)(?:\s+(?:c[uủ]a|s[oố]|l[aà]|kh[aá]ch|h[aà]ng|anh|ch[iị]|em|m[iì]nh|b[ạa]n|ông|bà)){0,3}(?:["']?\s*[:#=-]\s*["']?|[^\S\n]+["']?))(?!\d{4}\.\d{2}\.\d{2}(?:\.\d{2})?)(?:\d[\s./-]*){8,11}\d(?![\p{L}\d]|\.\d)/giu;
const PASSPORT_KW_RE = /(?:(?<![\p{L}\p{N}])|(?<=\\[nrt]))((?:passport(?:[_-]?(?:no|num(?:ber)?|id))?|h[oộ][\s_-]+chi[eế]u)(?:(?:[^\S\n]*[:#=-]\s*|\s+)(?:c[uủ]a|s[oố]|l[aà]|kh[aá]ch|h[aà]ng|anh|ch[iị]|em|m[iì]nh|b[ạa]n|ông|bà|no\.?|num(?:ber)?\.?|id\.?)){0,3}(?:["']?\s*[:#=-]\s*["']?|(?<=\.)[^\S\n]*["']?|[^\S\n]+["']?))(?:[A-Z]{1,2}(?:[ \t.-]*\d){6,9}|(?!\d{4}\.\d{2}\.\d{2}(?:\.\d{2})?)(?:\d[ \t.-]*){6,11}\d)(?![\p{L}\d]|\.\d)/giu;
const CCCD_SPACED_RE = /(?<![\p{L}\d.])0\d{2}[\s./-]\d{3}[\s./-]\d{3}[\s./-]\d{3}(?![\p{L}\d]|\.\d)(?!\s*(?:đ|vn[dđ]|đồng|usd|t[eệ]|rmb|kg|g|mg|mm|cm|m|km|w|kw|v|kv|a|hz|l[ií]t|ml|cbm|m3|t[aấ]n|c[aá]i|chi[eế]c|b[oộ]|%)(?![\p{L}\p{N}]))/giu;
const DOC12_RE = /(?<![\p{L}\d.])\d{12}(?![\p{L}\d]|\.\d)/gu;
const MST_BRANCH_RE = /(?<![\d.])\d{10}-\d{3}(?![\d]|\.\d)/g;
const MST_NUM = '(?:\\d{10}(?:-\\d{3})?|\\d{3}[\\s.-]\\d{3}[\\s.-]\\d{4}(?:[\\s.-]\\d{3})?|\\d{4}[\\s.-]\\d{3}[\\s.-]\\d{3}(?:[\\s.-]\\d{3})?)';
const UNIT_GUARD = '(?!\\s*(?:đ|vn[dđ]|đồng|usd|t[eệ]|rmb|triệu|nghìn|ngàn|tỷ|kg|g|mg|mm|cm|m|km|w|kw|v|kv|a|hz|l[ií]t|ml|cbm|m3|t[aấ]n|c[aá]i|chi[eế]c|b[oộ]|%)(?![\\p{L}\\p{N}]))';
const MST_KW_RE = new RegExp(`(?:(?<![\\p{L}\\p{N}])|(?<=\\\\[nrt]))(mst|m[aã]\\s+s[oố]\\s+thu[eế])(?:["']?[^\\S\\n]*[:#-])?(?:[^\\S\\n]+(?!(?:hs|hscode|t[oờơ]|khai)(?![\\p{L}\\p{N}]))(?:[\\p{N}&.,()-]*\\p{L}[\\p{L}\\p{N}&.,()-]*|\\p{N}{1,4})){0,16}(?:["']?\\s*[:#-]\\s*["']?|[^\\S\\n]+["']?)${MST_NUM}(?![\\d]|\\.\\d)${UNIT_GUARD}`, 'giu');
const MST_TAIL_RE = new RegExp(`${MST_NUM}$`);
const CUSTOMS_DOC_CTX_RE = /(?:t[oờơ]\s*khai|m[aã]\s*hs|hs\s*code|nh[oó]m\s*hs|m[aã]\s*h[aà]ng)(?:\s*tk)?\s*[:#-]?\s*$/iu;
const URL_CCCD_Q_RE = /(?<!\d)0\d{11}(?!\d)/g;
const URL_CCCD_PATH_RE = /([/:_;=.-]|%(?:25)?(?:2[fF]|3[aAbBdD])|(?:\/|;|%(?:25)?(?:2[fF]|3[aAbBdD]))(?![0-9a-f]{16,}(?![\p{L}\d]))[a-zA-Z]{1,24}(?:[0-9]{1,4}|[=:._-])?)0\d{11}(?![\p{L}\d])/gu;
const ECOM_HOSTS = /(?:^|\.)(?:1688|taobao|tmall|alicdn|alibaba)\.com$/i;
const OZ_HOSTS = /(?:^|\.)(?:uythacnhapkhau|thutucxuatnhapkhau)\.com$/i;
const hostIs = (head, re) => { try { return re.test(new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(head) ? head : `https://${head}`).hostname.replace(/\.+$/, '')); } catch { return false; } };
const isEcomCccdSegment = (head, offset) => /\/img(?:extra|\/ibank)(?:\/[^/?#]*)?$|\/(?:offer|item|product|goods)$/i.test(head.slice(0, offset)) && hostIs(head, ECOM_HOSTS);
const isSafeOzPath = (head, match, offset) => /^\/Users\/(?!oz(?:$|\/)|admin|root)/i.test(match) && !/secret|\.env|\.ssh|passwd/i.test(match) && /^(?:https?:\/\/[^/]+|[^/:]+)$/i.test(head.slice(0, offset)) && hostIs(head, OZ_HOSTS);
const cleanUrlHeadPath = (head) => head.replace(INTERNAL_URL_PATH_RE, (m, s1, s2, offset) => (s2 && isSafeOzPath(head, m, offset) ? m : `${s1 ?? s2 ?? ''}***`));

const looksSecret = (run) => /\d/.test(run) && /[A-Za-z]/.test(run);
const hasMatch = (re, s) => { re.lastIndex = 0; return re.test(s); };
const isCustomsCtx = (str, offset) => CUSTOMS_DOC_CTX_RE.test(str.slice(Math.max(0, offset - 32), offset));

const URL_TAIL_PATH_RE = new RegExp(`(^|[?&#=:(@/;+\\[\\\\]|(?<=%(?:25)?(?:${ENC_DELIM})))${pPre('[^&#\\s"\'()\\]]*')}|${pRaw('[^&#\\s"\'()\\]]*')}|\\/(?:${SYS_DIRS})(?:\\/|\\\\|%(?:25)?(?:2[fF]|5[cC]))[^&#\\s"\'()\\]]*`, 'g');
const scrubQuery = (urlPart) => {
  const u = urlPart.replace(URL_BEARER_RE, '$1***'), q = u.search(/[?#;]|%(?:25)?(?:3f|26|23|3b)/i);
  const head = cleanUrlHeadPath(q < 0 ? u : u.slice(0, q)).replace(SECRET_QUERY_RE, '$1***').replace(PII_QUERY_RE, '$1***');
  if (q < 0) return head;
  return head + u.slice(q).replace(SECRET_QUERY_RE, '$1***').replace(PII_QUERY_RE, '$1***').replace(EMAIL_RE, '[EMAIL]').replace(URL_CCCD_Q_RE, '***').replace(URL_TAIL_PATH_RE, '$1***').replace(LONG_RUN, (m) => (looksSecret(m) ? '***' : m));
};
const scrubUrlPath = (urlPart) => {
  const q = urlPart.search(/[?#;]|%(?:25)?(?:3f|26|23|3b)/i), head = q < 0 ? urlPart : urlPart.slice(0, q);
  const cleanHead = cleanUrlHeadPath(head).replace(URL_CCCD_PATH_RE, (m, sep, offset) => (isEcomCccdSegment(head, offset) ? m : `${sep}***`)).replace(PII_QUERY_RE, '$1***').replace(EMAIL_RE, '[EMAIL]');
  if (q < 0) return cleanHead;
  return cleanHead + urlPart.slice(q).replace(PII_QUERY_RE, '$1***').replace(EMAIL_RE, '[EMAIL]').replace(URL_CCCD_Q_RE, '***').replace(URL_TAIL_PATH_RE, '$1***');
};

function spliceSpans(str, spans) {
  if (!spans.length) return str;
  const merged = [];
  for (const [s, e] of [...spans].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const prev = merged[merged.length - 1];
    if (prev && s <= prev[1]) prev[1] = Math.max(prev[1], e); else merged.push([s, e]);
  }
  let out = '', cur = 0;
  for (const [s, e] of merged) { out += str.slice(cur, s) + '***'; cur = e; }
  return out + str.slice(cur);
}

function redactSeg(part, { preserveCustomsDoc = false, maskSpacedOnly = false, includeMstStk = false } = {}) {
  return part.split(UUID_SPLIT_RE).map((seg, i) => {
    if (i % 2 === 1) return seg;
    let out = seg.replace(EMAIL_RE, '[EMAIL]').replace(DOC_KW_RE, '$1***').replace(PASSPORT_KW_RE, '$1***')
      .replace(CCCD_SPACED_RE, (m, offset, str) => (preserveCustomsDoc && isCustomsCtx(str, offset) ? m : '***'));
    if (!maskSpacedOnly) out = out.replace(PII_QUERY_RE, '$1***').replace(DOC12_RE, (m, offset, str) => (preserveCustomsDoc && isCustomsCtx(str, offset) ? m : '***'));
    if (includeMstStk) { out = out.replace(MST_KW_RE, '$1: ***').replace(MST_BRANCH_RE, '***'); out = spliceSpans(out, timKhoangStk(out)); }
    return out;
  }).join('');
}

const HAS_PATH_HINT_RE = /(?:home|opt|Users|var|etc|root|\\\\|%(?:25)?5[cC]%(?:25)?5[cC]|[A-Za-z](?::|%(?:25)?3[aA])(?:\\|\/|%(?:25)?(?:5[cC]|2[fF])))/i;

/** Chỉ che bí mật/token và đường dẫn nội bộ (giữ nguyên URL và số nghiệp vụ, vẫn che token/PII trong query/fragment URL). */
export function redactSecrets(s) {
  const raw = String(s ?? '').replace(STACK, 'at [STACK]');
  const step0 = HAS_PATH_HINT_RE.test(raw) ? raw.split(URL_SPLIT_RE).map((part, i) => {
    if (i % 2 === 0) return part.replace(INTERNAL_PATH_RE, '$1***');
    const q = part.search(/[?#;]|%(?:25)?(?:3f|26|23|3b)/i);
    const head = cleanUrlHeadPath(q < 0 ? part : part.slice(0, q));
    const tail = q < 0 ? '' : part.slice(q).replace(URL_TAIL_PATH_RE, '$1***');
    return (head + tail).replace(URL_BEARER_RE, '$1***').replace(SECRET_QUERY_RE, '$1***');
  }).join('') : raw;
  const step1 = step0.replace(SECRET_QUERY_RE, '$1***').replace(URL_BEARER_RE, '$1***').replace(BEARER, 'Bearer ***')
    .replace(DIGEST_AUTH_RE, '$1$2$3***').replace(AUTH_HEADER_RE, '$1***').replace(COOKIE_HEADER_RE, '$1$2$3***')
    .replace(SECRET_KV_RE, '$1***').replace(BOT_TOKEN, 'bot***').replace(KNOWN_SECRET_RE, '***');
  return step1.split(URL_SPLIT_RE).map((part, i) => (
    i % 2 === 1 ? scrubQuery(part) : part.replace(LONG_RUN, (m) => (looksSecret(m) ? '***' : m))
  )).join('');
}

/** Che Email và CCCD/CMND ngoài URL/UUID (dùng cho anonymizer / an-danh; có thể giữ `tờ khai tk <12 số>`). */
export function redactIdentity(s, { preserveCustomsDoc = false, maskSpacedOnly = false, includeMstStk = false } = {}) {
  const base = String(s ?? '').split(URL_SPLIT_RE).map((p, i) => (i % 2 === 1 ? (maskSpacedOnly ? p : scrubUrlPath(p)) : redactSeg(p, { preserveCustomsDoc, maskSpacedOnly, includeMstStk }))).join('');
  if (maskSpacedOnly) return base;
  const segments = [];
  let collapsed = '', last = 0;
  for (const m of base.matchAll(SKIP_RE)) {
    if (m.index > last) { const t = base.slice(last, m.index), cs = collapsed.length; collapsed += t; segments.push({ text: t, isSkip: false, cs, ce: collapsed.length }); }
    const cs = collapsed.length; collapsed += ' '; segments.push({ text: m[0], isSkip: true, cs, ce: collapsed.length }); last = m.index + m[0].length;
  }
  if (last < base.length) { const t = base.slice(last), cs = collapsed.length; collapsed += t; segments.push({ text: t, isSkip: false, cs, ce: collapsed.length }); }
  const spans = [];
  for (const m of collapsed.matchAll(DOC_KW_RE)) spans.push([m.index + m[1].length, m.index + m[0].length]);
  for (const m of collapsed.matchAll(PASSPORT_KW_RE)) spans.push([m.index + m[1].length, m.index + m[0].length]);
  for (const m of collapsed.matchAll(CCCD_SPACED_RE)) if (!(preserveCustomsDoc && isCustomsCtx(collapsed, m.index))) spans.push([m.index, m.index + m[0].length]);
  for (const m of collapsed.matchAll(DOC12_RE)) if (!(preserveCustomsDoc && isCustomsCtx(collapsed, m.index))) spans.push([m.index, m.index + m[0].length]);
  if (includeMstStk) {
    for (const m of collapsed.matchAll(MST_KW_RE)) { const t = m[0].match(MST_TAIL_RE); if (t) spans.push([m.index + t.index, m.index + m[0].length]); }
    spans.push(...timKhoangStk(collapsed));
  }
  if (!spans.length) return base;
  return segments.map((seg) => {
    if (seg.isSkip) return seg.text;
    const segSpans = [];
    for (const [cs, ce] of spans) {
      if (ce <= seg.cs || cs >= seg.ce) continue;
      const ls = Math.max(cs, seg.cs) - seg.cs, le = Math.min(ce, seg.ce) - seg.cs, sub = seg.text.slice(ls, le), lead = sub.search(/\S/);
      if (lead >= 0) segSpans.push([ls + lead, le - (sub.length - sub.trimEnd().length)]);
    }
    return spliceSpans(seg.text, segSpans);
  }).join('');
}

/** Thay bí mật và PII nhạy cảm bằng '***' / '[EMAIL]'. Không động tới URL hợp lệ, UUID, mã HS hay số tiền. */
export const redact = (s) => redactIdentity(redactSecrets(s), { includeMstStk: true });

function hasUrlPii(text) {
  if (hasMatch(PII_QUERY_RE, text)) return true;
  for (const u of text.match(URL_RE) || []) {
    if (hasMatch(EMAIL_RE, u)) return true;
    const q = u.search(/[?#;]|%(?:25)?(?:3f|26|23|3b)/i), head = q < 0 ? u : u.slice(0, q), tail = q < 0 ? '' : u.slice(q);
    for (const m of head.matchAll(URL_CCCD_PATH_RE)) if (!isEcomCccdSegment(head, m.index)) return true;
    if (tail && (hasMatch(URL_CCCD_Q_RE, tail) || hasMatch(PII_QUERY_RE, tail))) return true;
  }
  return false;
}

function hasUrlPath(text) {
  for (const u of text.match(URL_RE) || []) {
    const q = u.search(/[?#;]|%(?:25)?(?:3f|26|23|3b)/i), head = q < 0 ? u : u.slice(0, q), tail = q < 0 ? '' : u.slice(q);
    for (const m of head.matchAll(INTERNAL_URL_PATH_RE)) if (!(m[2] && isSafeOzPath(head, m[0], m.index))) return true;
    if (tail && hasMatch(URL_TAIL_PATH_RE, tail)) return true;
  }
  return false;
}

/** null nếu sạch; ngược lại loại lộ đầu tiên tìm thấy. */
export function findLeak(s, banned = []) {
  const text = String(s ?? ''), noUrl = text.replace(URL_RE, ' ');
  if (PATH.test(noUrl) || hasUrlPath(text)) return 'path';
  if (hasMatch(STACK, text)) return 'stack';
  if (hasMatch(BOT_TOKEN, text) || hasMatch(KNOWN_SECRET_RE, text) || hasMatch(SECRET_QUERY_RE, text) || hasMatch(URL_BEARER_RE, text)) return 'secret';
  if (SECRET_SHAPES.test(text) || hasMatch(DIGEST_AUTH_RE, text) || hasMatch(AUTH_HEADER_RE, text) || hasMatch(COOKIE_HEADER_RE, text) || hasMatch(SECRET_KV_RE, text)) return 'secret';
  for (const run of noUrl.match(LONG_RUN) || []) if (looksSecret(run)) return 'secret';
  for (const re of banned) { re.lastIndex = 0; if (re.test(text)) return 'banned'; }
  const piiText = noUrl.replace(UUID_RE, ' ');
  if (hasUrlPii(text) || hasMatch(EMAIL_RE, piiText) || hasMatch(DOC_KW_RE, piiText) || hasMatch(PASSPORT_KW_RE, piiText)
    || hasMatch(CCCD_SPACED_RE, piiText) || hasMatch(DOC12_RE, piiText) || hasMatch(MST_BRANCH_RE, piiText)
    || hasMatch(MST_KW_RE, piiText) || timKhoangStk(piiText).length > 0) return 'pii';
  return null;
}
