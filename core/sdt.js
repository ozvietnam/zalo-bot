// Ngữ pháp SĐT — nguồn DUY NHẤT cho core/customers.js và che log (scripts/audit.mjs).
// Bất biến: CHE (cheSdt) luôn rộng hơn LÕI (extractPhone).

/** Chuẩn hoá một số về dạng chỉ chữ số. */
const digitsOf = (s) => String(s ?? '').replace(/\D/g, '');

export const DEFAULT_HOTLINE = '0972 433 318';
export const DEFAULT_COMPANY_PHONES = Object.freeze(new Set(['0972433318']));

const EXT_KW_PATTERN = '(?:(?:ext|m[aá]y\\s+(?:nh[aá]nh|l[eẻ])|nh[aá]nh|l[eẻ]|line)[:.\\-]?|#)';
export const EXT_KEYWORD_RE = new RegExp(`(?:\\(\\s*${EXT_KW_PATTERN}\\s*\\d{1,4}\\s*\\)|(?<!\\p{L})${EXT_KW_PATTERN}\\s*\\d{1,4}(?!\\d))`, 'giu');
const EXT_TAIL_RE = new RegExp(`(?<=\\d[\\d\\s.()\\-–—\\u2212]{7,})(?:\\(\\s*(?:${EXT_KW_PATTERN}\\s*\\d{1,4}|\\d{1,3})\\s*\\)|(?<!\\p{L})${EXT_KW_PATTERN}\\s*\\d{1,4}(?!\\d))[\\s\\S]*$`, 'iu');
export const INTL_ZERO_PAREN_RE = /(?<![\d])((?:\+?84|0084)(?:\s*\))?)\s*\(\s*0\s*\)\s*/gi;
export const hasIntlPlus = (s, pos, allowSpace = true) => pos > 0 && (s[pos - 1] === '+' || (allowSpace && /(?:^|[^\d)\]])\s*\+\s*$/.test(s.slice(Math.max(0, pos - 8), pos))));

/** Chuẩn hoá SĐT về chỉ chữ số; đầu 00840/0084/840/84 -> 0 + 9/10 số. */
export function normPhoneDigits(raw) {
  const s = String(raw ?? '').normalize('NFKC').trim().replace(INTL_ZERO_PAREN_RE, '$1 ');
  const d = digitsOf(s.replace(EXT_TAIL_RE, ''));
  if ((d.length === 14 || d.length === 15) && d.startsWith('00840')) return '0' + d.slice(5);
  if ((d.length === 13 || d.length === 14) && d.startsWith('0084')) return '0' + d.slice(4);
  if ((d.length === 12 || d.length === 13) && d.startsWith('840')) return '0' + d.slice(3);
  if ((d.length === 11 || d.length === 12) && d.startsWith('84') && !d.startsWith('840')) return '0' + d.slice(2);
  return d;
}

const isCompanyDigits = (d) => ((d.length === 10 || d.length === 11) && d[0] === '0') || (d.length === 12 && d.startsWith('84')) || (d.length === 13 && d.startsWith('0084'));

/** Tạo Set SĐT công ty đã chuẩn hoá, luôn gồm hotline mặc định + các số hợp lệ trong list. */
export function buildCompanyPhoneSet(list = []) {
  const out = new Set(DEFAULT_COMPANY_PHONES);
  const items = typeof list === 'string' ? list.split(',') : (list ?? []);
  for (const raw of items) { const d = normPhoneDigits(raw); if (isCompanyDigits(d)) out.add(d); }
  return out;
}

/**
 * Mã HS có phải không? Mã HS dài 8 hoặc 10 số, không bắt đầu bằng `0`.
 * Nếu chuỗi có dấu tách thì nhóm số phải đúng dạng 4+2+2 (8 số) hoặc
 * 4+2+2+2 (10 số) — nhất quán với nhau, nếu không thì `8413.70.9090` (4+2+4)
 * sẽ bị coi là mã HS còn `8413.70.90.90` thì không.
 * Vì SĐT Việt Nam luôn bắt đầu bằng `0` nên luật này không loại nhầm SĐT thật.
 */
export function looksLikeHsCode(digits) {
  const raw = String(digits ?? '');
  const d = digitsOf(raw);
  if (d.length !== 8 && d.length !== 10) return false;
  if (d.startsWith('0')) return false; // SĐT Việt Nam luôn bắt đầu bằng 0
  const groups = raw.split(/[^\d]+/).filter(Boolean);
  if (groups.length > 1) {
    // Có dấu phân tách thì bắt buộc đúng nhóm 4+2+2 hoặc 4+2+2+2.
    const shape = groups.map((g) => g.length).join('+');
    if (shape !== '4+2+2' && shape !== '4+2+2+2') return false;
  }
  return true;
}

/** SĐT nội địa hợp lệ: `0` + 3|5|7|8|9 + 8 số. */
export const isDomestic = (d) => d.length === 10 && d[0] === '0' && '35789'.includes(d[1]);
/** SĐT quốc tế hợp lệ: `84` + 9 số (tổng 11 số) -> `0` + 9 số. */
export const isInternational = (d) => d.length === 11 && d.startsWith('84') && '35789'.includes(d[2]);
const VN_84_RE = /^84(?:3[2-9]|5[25689]|7[06-9]|8[1-9]|9\d)/;
const VN_84_12_RE = /^84(?:2\d|0(?:3[2-9]|5[25689]|7[06-9]|8[1-9]|9\d))/;
const HS_CH84_RE = /^84(?:0[1-9]|[1-7]\d|8[0-7])$/;
const HS_44_11_RE = /^84(?:70\.1000|79\.8900)$/;
const HS_44_12_RE = /^8421\.(?:1[129]|2[1239]|3[129]|9[19])(?:00|10|19|20|90|99)$|^8424\.(?:10|20|30|4[19]|8[29]|90)(?:00|90)$|^8428\.(?:1000|2000|3[123]00|39(?:10|90)|4000|6000|9000)$/;

/** Chuẩn hoá dãy chữ số thành SĐT `0...` nếu hợp lệ (nội địa 10/11 số hoặc quốc tế 84/840/0084/00840); ngược lại null. */
export function matchPhoneDigits(d, coMaHs = false) {
  if (isDomestic(d) || (d.length === 11 && d.startsWith('02'))) return d;
  if (isInternational(d)) return coMaHs ? null : '0' + d.slice(2);
  if (!coMaHs && d.length === 12 && d.startsWith('842')) return '0' + d.slice(2);
  if (!coMaHs && d.length === 12 && d.startsWith('840') && '35789'.includes(d[3])) return '0' + d.slice(3);
  if (!coMaHs && d.length === 13 && d.startsWith('8402')) return '0' + d.slice(3);
  if (d.length === 13 && d.startsWith('0084') && '35789'.includes(d[4])) return '0' + d.slice(4);
  if (d.length === 14 && d.startsWith('00842')) return '0' + d.slice(4);
  if (d.length === 14 && d.startsWith('00840') && '35789'.includes(d[5])) return '0' + d.slice(5);
  if (d.length === 15 && d.startsWith('008402')) return '0' + d.slice(5);
  return null;
}

// Dấu phân tách (rộng hơn lõi core/customers.js để che >= lõi nhận).
const INV_CTRL_TEST_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u034F\u061C\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF]/;
const LOP_DAU = '.\\-–—\\u2212\\s()';
const DICH = new RegExp(`([${LOP_DAU}]+)`);
const CHAY = new RegExp(`\\d+(?:[${LOP_DAU}]+\\d+)*`, 'g');

/** Lát cắt (nhóm `i..j`) có bắt đầu bằng mã HS Ch.84 (4+2+2/4+2+2+2 hoặc 4+4 hợp lệ) không? */
export function batDauBangMaHs(nhom, i, j, seps = []) {
  const full = nhom.slice(i, j + 1).map((g) => (typeof g === 'string' ? g : g.d)).join('');
  const g0 = typeof nhom[i] === 'string' ? nhom[i] : nhom[i].d;
  const isVn422 = (full.length === 11 && VN_84_RE.test(full))
    || (full.length === 12 && VN_84_12_RE.test(full))
    || (full.length === 13 && /^8402/.test(full));
  for (let k = i; k <= j; k += 1) {
    const seg = nhom.slice(i, k + 1).map((g) => (typeof g === 'string' ? g : g.d)).join('.');
    if (looksLikeHsCode(seg)) {
      if (seg.startsWith('84') && !HS_CH84_RE.test(seg.slice(0, 4))) continue;
      if (k === i + 2 && isVn422) {
        const g2 = typeof nhom[k] === 'string' ? nhom[k] : nhom[k].d;
        if (seps[i]?.trim() === '.' && seps[i + 1]?.trim() === '.' && (j === k || (g2 === '00' && /^\s+$/.test(seps[i + 2] ?? '')))) return true;
        continue;
      }
      return true;
    }
    if (k === i + 1 && /^\d{4}\.\d{4}$/.test(seg) && !seg.startsWith('0')) {
      if (j > k && (seps[i]?.trim() || seps[i + 1]?.trim())) continue;
      if (seg.startsWith('84') && !HS_CH84_RE.test(g0)) continue;
      if (full.length === 11) { if (!VN_84_RE.test(full) || HS_44_11_RE.test(seg)) return true; continue; }
      if (/^840[235789]/.test(full)) continue;
      if (full.length === 12 && /^842\d/.test(full)) { if (HS_44_12_RE.test(seg)) return true; continue; }
      return true;
    }
  }
  return false;
}

/** Luật che SĐT rộng hơn lõi (che ⊇ extractPhone). */
const laSoDienThoai = (d, coMaHs, keep8471 = false) => {
  if ((d.length === 10 && d[0] === '0') || (d.length === 11 && /^0[12]/.test(d))) return true;
  if (d.length === 11 && d.startsWith('84')) return !coMaHs || keep8471;
  if (d.length === 12 && /^84(?:2|0[235789])/.test(d)) return !coMaHs;
  if (d.length === 13 && /^840[12]/.test(d)) return !coMaHs;
  if ((d.length === 13 && d.startsWith('0084')) || (d.length === 14 && /^0084[012]/.test(d)) || (d.length === 15 && /^00840[12]/.test(d))) return true;
  return false;
};

/** Gộp các khoảng chồng lấn / liền nhau thành các khoảng không chồng, tăng dần. */
function gopKhoang(spans) {
  const xep = [...spans].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const ra = [];
  for (const [s, e] of xep) {
    const cuoi = ra[ra.length - 1];
    if (cuoi && s <= cuoi[1]) cuoi[1] = Math.max(cuoi[1], e);
    else ra.push([s, e]);
  }
  return ra;
}

/** Tìm các khoảng `[từ, đến)` trong `src` (đã NFKC) là SĐT. */
function spansTrong(src, allow = null) {
  const cleanSrc = INV_CTRL_TEST_RE.test(src) ? src.replace(new RegExp(INV_CTRL_TEST_RE.source, 'g'), ' ') : src;
  const scanSrc = cleanSrc
    .replace(EXT_KEYWORD_RE, (m) => ' '.repeat(m.length))
    .replace(INTL_ZERO_PAREN_RE, (m, p) => p + ' '.repeat(m.length - p.length));
  const spans = [];
  for (const c of scanSrc.matchAll(CHAY)) {
    const run = c[0];
    const goc = c.index;
    const nhom = [];
    let vi = 0;
    for (const phan of run.split(DICH)) {
      if (phan === undefined) continue;
      if (/^\d+$/.test(phan)) nhom.push({ s: goc + vi, e: goc + vi + phan.length, d: phan });
      vi += phan.length;
    }
    const seps = nhom.slice(1).map((g, idx) => scanSrc.slice(nhom[idx].e, g.s));
    for (let i = 0; i < nhom.length; i += 1) {
      let matchedPrev = false, dPrev = '';
      const hasPlus = nhom[i].d.startsWith('84') && hasIntlPlus(scanSrc, nhom[i].s, i === 0);
      for (let j = i; j < nhom.length; j += 1) {
        if (j > i) {
          const sep = scanSrc.slice(nhom[j - 1].e, nhom[j].s);
          const minDone = dPrev.startsWith('0084') ? 13 : (dPrev.startsWith('84') ? 11 : 10);
          const isTrailingParen = matchedPrev && (!dPrev.startsWith('0084') || dPrev.length >= 13) && sep.includes('(') && /^\s*\)/.test(scanSrc.slice(nhom[j].e));
          if (isTrailingParen || (dPrev.length >= minDone && /[-–—\u2212]/.test(sep) && (/\s/.test(sep) || nhom[j].d.length === 1)) || (matchedPrev && allow && allow.has(normPhoneDigits(dPrev)))) break;
        }
        let d = '';
        for (let k = i; k <= j; k += 1) d += nhom[k].d;
        if (d.length > 15) break; // số > 15 chữ số không phải SĐT
        // Chỉ lát bắt đầu bằng `84` mới cần biết nó có bắt đầu bằng mã HS không.
        const coMaHs = !hasPlus
          && (((d.length === 11 || d.length === 12) && d.startsWith('84')) || (d.length === 13 && d.startsWith('840')))
          && batDauBangMaHs(nhom, i, j, seps);
        if (laSoDienThoai(d, coMaHs, nhom[i].d === '84712345')) {
          spans.push([nhom[i].s, nhom[j].e]);
          matchedPrev = true;
          dPrev = d;
          continue; // vẫn thử lát dài hơn (lát 13 chữ số của `0084…`)
        }
        matchedPrev = false;
        dPrev = d;
        // Không khớp luật che → thử lát dài hơn (giống hệt `continue` của lõi).
        // Lát này có phải mã HS (8/10 số, không bắt đầu bằng 0) thì cũng vậy:
        // mã HS không khớp luật che nên vốn không bị che; hai nhánh cùng dẫn tới
        // "thử lát dài hơn" — giữ đúng hành vi lõi.
        if (looksLikeHsCode(nhom.slice(i, j + 1).map((g) => g.d).join('.'))) continue;
      }
    }
  }
  // "+84 …" và "(+84) …" / "(024) …": che luôn `+` và `(` mở nếu `)` nằm gọn trong khoảng che.
  for (const sp of spans) {
    if (scanSrc.startsWith('84', sp[0])) {
      let p = sp[0];
      while (p > 0 && /\s/.test(scanSrc[p - 1])) p -= 1;
      if (p > 0 && scanSrc[p - 1] === '+') {
        let bp = p - 1;
        while (bp > 0 && /\s/.test(scanSrc[bp - 1])) bp -= 1;
        if (p === sp[0] || bp === 0 || !/[\d)\]]/.test(scanSrc[bp - 1])) sp[0] = p - 1;
      }
    }
    let q = sp[0];
    while (q > 0 && /\s/.test(scanSrc[q - 1])) q -= 1;
    if (q > 0 && scanSrc[q - 1] === '(') {
      let depth = 1;
      for (let k = sp[0]; k < sp[1]; k += 1) {
        if (scanSrc[k] === '(') depth += 1;
        else if (scanSrc[k] === ')' && --depth === 0) { sp[0] = q - 1; break; }
      }
    }
  }
  return gopKhoang(spans);
}

/**
 * Các khoảng `[từ, đến)` trong `text` là số điện thoại cần che.
 * @param {string} text
 * @returns {Array<[number, number]>}
 */
export function findPhoneSpans(text) { return spansTrong(String(text ?? '').normalize('NFKC')); }

function toAllowSet(allowPhones) {
  if (!allowPhones) return null;
  const items = typeof allowPhones === 'string' ? [allowPhones] : allowPhones?.[Symbol.iterator] ? allowPhones : [];
  const allow = new Set();
  for (const p of items) { const d = normPhoneDigits(p); if (d) allow.add(d); }
  return allow.size ? allow : null;
}

/** Che mọi số điện thoại trong văn bản bằng `***` (giữ nguyên số trong `opts.allowPhones` nếu truyền). */
export function cheSdt(text, opts = {}) {
  const src = String(text ?? '').normalize('NFKC');
  const allow = toAllowSet(opts?.allowPhones);
  let spans = spansTrong(src, allow);
  if (allow && spans.length) spans = spans.filter(([s, e]) => !allow.has(normPhoneDigits(src.slice(s, e))));
  if (!spans.length) return src;
  let ra = '', cur = 0;
  for (const [s, e] of spans) { ra += src.slice(cur, s) + '***'; cur = e; }
  return ra + src.slice(cur);
}
