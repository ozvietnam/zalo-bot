// Tóm tắt ký ức dài hạn Tầng 2 (T1203, Spec 012).
// Tuân thủ Điều VI (< 180 dòng, 0 dependency ngoài) và Điều IX (che SĐT + bí mật tuyệt đối).
import { redact } from './redact.js';
import { cheSdt, looksLikeHsCode, DEFAULT_COMPANY_PHONES } from './sdt.js';
import { isCloser, normVi } from './text.js';

const MAX_SUMMARY_CHARS = 800;
const EXTRA_SECRETS = /\bsk-[\w-]{16,}|\bEAA[A-Za-z0-9]{20,}/g;
const GREETING_RE = /^(?:(?:xin\s+)?chao(?:\s+(?:anh|chi|em|ban|shop|ad|oz))?(?:\s+(?:anh|chi|em|ban|shop|ad|oz))?|alo+|hello|hi)(?:\s+(?:a|nhe|nha))?$/i;

const METRIC_RE = /\b\d+(?:[.,]\d+)?\s*(?:kg|ký|ki-lô|tấn|tạ|cbm|m3|m³|khối|lít|kiện|thùng|carton|cont|container|pallet)\b/giu;
const ROUTE_RE = /(?:từ|tu)\s+([^,.;\n?!]{2,35}?)\s+(?:về|ve|đến|den|sang|tới|toi|->|→)\s+([^,.;\n?!]{2,35})/giu;
const HS_RE = /(?<![\d/]|(?:\d[.,]))([1-9]\d{3})([.\s]?)(\d{2})\2(\d{2})(?![\d/]|(?:[.,]\d))/g;

const LABELED_PRODUCT_RE = /(?:tên hàng|mặt hàng|hàng hóa|sản phẩm|mô tả)\s*:\s*([^.\n;?!]{2,90})/i;
const DEMAND_PRODUCT_RE = /(?:cần nhập khẩu|muốn nhập khẩu|nhập khẩu|cần nhập|muốn nhập|hỏi nhập|xuất khẩu|nhờ gửi|gửi hàng|tìm nguồn|phân loại|tra mã|cần mua|cho em hỏi|báo giá(?:\s+(?:giúp|cho)\s+(?:em|mình|anh|chị))?)\s+(?:lô\s+|mặt hàng\s+|hàng\s+)?([^.\n;?!]{3,110})/i;

const maskAll = (s, companyPhones = DEFAULT_COMPANY_PHONES) => cheSdt(redact(String(s ?? '')).replace(EXTRA_SECRETS, '***'), { allowPhones: companyPhones });

function cleanDemandPhrase(raw) {
  const s = String(raw ?? '')
    .replace(/,?\s*(?:mã\s*hs|mã|hs)\s*:?\s*[1-9]\d{3}(?:[.\s]?\d{2}){2}\b.*$/i, '')
    .replace(/,?\s*(?:gọi|liên hệ|sđt|số)\s+\*{3}.*$/i, '')
    .replace(/\s*(?:nhé|nha|ạ|với|giúp em|giúp mình|giúp anh|giúp chị)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s || s.length < 3 || /^\*{3}$/.test(s)) return '';
  if (/^(?:cuoc|gia|gia cuoc|bao gia|thue|thu tuc|cai nay|chut|ti|uy thac|khieu nai|(?:hang\s+)?hoa\s+chinh\s+ngach|(?:hang\s+)?chinh\s+ngach|tieu\s+ngach|nhap\s+khau(?:\s+chinh\s+ngach)?|thu\s+tuc\s+hai\s+quan|tu\s+van)\b/i.test(normVi(s))) return '';
  return s.length > 90 ? s.slice(0, 87).trim() + '...' : s;
}

function extractRequests(normText, reqs) {
  if (/(?:bao gia|tinh cuoc|gia cuoc|bang gia|phi van chuyen|bao phi)/.test(normText)) reqs.add('Báo giá / cước');
  if (/(?:uy thac|xnk tron goi|thu tuc tron goi|dung ten nhap)/.test(normText)) reqs.add('Ủy thác XNK');
  if (/(?:chinh ngach)/.test(normText)) reqs.add('Nhập khẩu chính ngạch');
  if (/(?:khieu nai|den bu|hong hang|mat hang|thieu hang|sai hang|tre hang|hoan tien)/.test(normText)) reqs.add('Khiếu nại / sự cố');
}

function extractBulletsFromOlder(olderMessages, prevHs = [], companyPhones = DEFAULT_COMPANY_PHONES) {
  const products = [];
  const hsCodes = new Set(prevHs);
  const metrics = [];
  const routes = [];
  const reqs = new Set();

  for (const m of olderMessages) {
    const speaker = typeof m === 'string' ? 'khach' : (m?.speaker ?? (m?.role === 'assistant' ? 'bot' : 'khach'));
    const raw = typeof m === 'string' ? m : (m?.text ?? m?.content ?? '');
    const clean = maskAll(raw, companyPhones).replace(/\s+/g, ' ').trim();
    if (!clean) continue;

    for (const match of clean.matchAll(HS_RE)) {
      const code = `${match[1]}${match[3]}${match[4]}`;
      if (looksLikeHsCode(code)) hsCodes.add(code);
    }

    if (speaker === 'bot' || m?.role === 'system') continue;
    const norm = normVi(clean);
    const normNoPunct = norm.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (isCloser(clean) || GREETING_RE.test(normNoPunct) || /^\*{3}$/.test(clean)) continue;

    extractRequests(norm, reqs);

    for (const mm of clean.matchAll(METRIC_RE)) {
      const val = mm[0].replace(/\s+/g, ' ').trim();
      if (!metrics.some((x) => normVi(x) === normVi(val))) metrics.push(val);
    }
    for (const rm of clean.matchAll(ROUTE_RE)) {
      const route = `${rm[1].trim()} → ${rm[2].trim()}`;
      if (!routes.some((x) => normVi(x) === normVi(route))) routes.push(route);
    }

    const pMatch = LABELED_PRODUCT_RE.exec(clean) || DEMAND_PRODUCT_RE.exec(clean);
    if (pMatch) {
      const phrase = cleanDemandPhrase(pMatch[1]);
      if (phrase && !products.some((x) => normVi(x) === normVi(phrase))) products.push(phrase);
    }
  }

  const out = [];
  for (const p of products) out.push(`Nhu cầu mặt hàng: ${p}`);
  if (hsCodes.size) out.push(`Mã HS từng nhắc: ${[...hsCodes].slice(-5).join(', ')}`);
  if (metrics.length) out.push(`Khối lượng/thể tích: ${metrics.slice(-5).join(', ')}`);
  for (const r of routes) out.push(`Tuyến vận chuyển: ${r}`);
  if (reqs.size) out.push(`Yêu cầu: ${[...reqs].join(', ')}`);
  return out;
}

function normBulletKey(line) {
  const body = line.replace(/^[-•*]\s*/, '').trim();
  const colon = body.indexOf(':');
  const payload = colon > 0 ? body.slice(colon + 1) : body;
  return normVi(payload.replace(/→|->/g, ' '));
}

function capLength(bullets, maxChars) {
  const list = [...bullets];
  const format = (arr) => arr.map((b) => `- ${b}`).join('\n');
  while (list.length > 1 && format(list).length > maxChars) list.shift();
  let text = format(list);
  if (text.length > maxChars) text = text.slice(0, maxChars - 3).trimEnd() + '...';
  return text;
}

export function createMemorySummary({ maxRecentTurns = 12, maxBullets = 8, companyPhones = DEFAULT_COMPANY_PHONES } = {}) {
  const recentLimit = Math.max(0, Number(maxRecentTurns) || 0);
  const bulletLimit = Math.max(1, Number(maxBullets) || 8);

  function shouldSummarize(messages) {
    return Array.isArray(messages) && messages.length > recentLimit;
  }

  function buildEpisodicSummary(messages, prevSummary = '') {
    const prevRaw = String(prevSummary ?? '')
      .split(/\r?\n/)
      .map((l) => maskAll(l.replace(/^[-•*]\s*/, '').trim(), companyPhones))
      .filter(Boolean);

    const prevHs = [];
    const prevLines = [];
    for (const line of prevRaw) {
      if (/^mã hs từng nhắc:/i.test(line)) {
        for (const m of line.matchAll(HS_RE)) prevHs.push(`${m[1]}${m[3]}${m[4]}`);
      } else {
        prevLines.push(line);
      }
    }

    const older = shouldSummarize(messages) ? messages.slice(0, messages.length - recentLimit) : [];
    const freshLines = older.length
      ? extractBulletsFromOlder(older, prevHs, companyPhones)
      : (prevHs.length ? [`Mã HS từng nhắc: ${[...new Set(prevHs)].slice(-5).join(', ')}`] : []);
    if (!prevLines.length && !freshLines.length) return '';

    const byKey = new Map();
    for (const raw of [...prevLines, ...freshLines]) {
      const clean = maskAll(raw.trim(), companyPhones);
      if (!clean) continue;
      const key = normBulletKey(clean) || normVi(clean);
      if (byKey.has(key)) byKey.delete(key);
      byKey.set(key, clean);
    }

    const merged = [...byKey.values()];
    if (!merged.length) return '';
    return maskAll(capLength(merged.slice(-bulletLimit), MAX_SUMMARY_CHARS), companyPhones);
  }

  return { shouldSummarize, buildEpisodicSummary };
}
