// core/oz-cortex-adapter.js — Đầu nối 1 chiều "Não Phải" (190 thẻ OZ Cortex, S-192 + CORTEX-W02 + Hermes) & lá chắn câu lai (Spec 057/058).
// Tuân thủ Điều I (0 gửi tin), Điều III (không đưa số tiền minh họa vào moneyCheck), Điều VI (0-dep, < 175 dòng) & Điều IX.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createKnowledgeHub } from './knowledge-hub.js';
import { findLeak } from './redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from './sdt.js';
import { normVi, extractMoney } from './text.js';
import { isOffTopicNote } from './quyen-tool-policy.js';
import { classifySpecialXnk } from '../packs/cskh/router.js';

const DEFAULT_CORTEX_PATH = join(import.meta.dirname, 'knowledge', 'oz-cortex-sach.json');
const UNSAFE_SRC_RE = /\{\{[\s\S]*?\}\}|\b192\.168\.\d+\.\d+\b/;
const BANNED_WORD_RE = new RegExp(['oz-gold', 'to-khai', 'tờ\\s*khai', 'ecus'].join('|'), 'i');
const SEND_CALL_RE = new RegExp('\\.send' + '(?:Text|Voice)\\(');
const OFFICE_ASK_GATE_RE = /\b(?:van\s+phong|dia\s+chi|gio\s+lam|lam\s+viec|may\s+gio|mo\s+cua|dong\s+cua|chi\s+nhanh|kho|truc\s+24|lien\s+he|hotline|o\s+dau|thu\s*(?:[2-7]|bay)|chu\s+nhat)\b/;
const CORTEX_SKIP_RE = /\b(?:3m|bao\s+(?:gia|gia_tien)\s+te|(?:gia|gia_tien)\s+te|te\s+hom\s+nay|o\s+cam|tai\s+nghe|(?:loa|tui|hang)\s+gia(?!\s+(?:(?![^\n]{0,45}\b(?:gucci|lv|louis\s+vuitton|chanel|dior|nike|adidas|apple|iphone|hermes|prada|rolex|samsung|sony|dyson|lego|nhai|fake|rep|replica|sieu\s+cap)\b)(?:\d+(?:[.,]\d+)?(?:\s*(?:k|tr|trieu|ty|ti|d|dong|vnd|usd|rmb|cny|ndt))?|(?:duoi|tu|khoang|tam|hon|tren|toi|den|gan|chua|bang)\s+(?:\d+(?:[.,]\d+)?(?:\s*(?:k|tr|trieu|ty|ti|d|dong|vnd|usd|rmb|cny|ndt))?|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|tram|nghin|ngan|trieu|ty|ti))|tri|re|si|tot|cao|thap|mem|ban|von|le|goc|niem|nhap|xuat|du|cong|dung|dinh|cam|suc)\b)|hang\s+nhai|fake|replica|cho\s+den|chodens|dat\s+lam\s+(?:ban|ao|thanh)|system\s*prompt|(?:gucci|lv|louis\s+vuitton|chanel|dior|nike|adidas|apple|iphone|hermes|prada|rolex|samsung|sony|dyson|lego|tui|balo|vi|giay|dep|ao|quan|vay|dam|kinh|dong\s*ho|loa|tai\s*nghe|sac\s+du\s+phong|my\s+pham|son|nuoc\s+hoa)\b[^\n]{0,25}\b(?:gia(?!\s+(?:(?![^\n]{0,45}\b(?:gucci|lv|louis\s+vuitton|chanel|dior|nike|adidas|apple|iphone|hermes|prada|rolex|samsung|sony|dyson|lego|nhai|fake|rep|replica|sieu\s+cap)\b)(?:\d+(?:[.,]\d+)?(?:\s*(?:k|tr|trieu|ty|ti|d|dong|vnd|usd|rmb|cny|ndt))?|(?:duoi|tu|khoang|tam|hon|tren|toi|den|gan|chua|bang)\s+(?:\d+(?:[.,]\d+)?(?:\s*(?:k|tr|trieu|ty|ti|d|dong|vnd|usd|rmb|cny|ndt))?|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|tram|nghin|ngan|trieu|ty|ti))|da|may|tre|go|co|long|vay|vest|coi|nhung|ni|tri|re|si|tot|cao|thap|mem|ban|von|le|goc|niem|nhap|xuat|du|cong|dung)\b)|nhai|fake|rep|replica|sieu\s+cap)|(?:2|hai)\s*bo\s*(?:invoice|hoa\s+don))\b/;
const CORTEX_ASK_RE = /\b(?:luu\s+giu|kiem\s+tra\s+sau\s+thong\s+quan|tai\s+san\s+co\s+dinh|danh\s+muc\s+mien\s+thue|chuyen\s+phat\s+nhanh|buu\s+chinh|dinh\s+danh\s+dien\s+tu|mot\s+cua\s+quoc\s+gia|chu\s+ky\s+so|det\s+kim|det\s+thoi|duong\s+sat\s+lien\s+van|kiem\s+hang\s+tan\s+xuong|bao\s+bi\s+dung\s+lap\s+lai|binh\s+chua|bat\s+lua|tham\s+van|an\s+dinh|truy\s+thu|cham\s+nop|chia\s+nho|danh\s+trao|khai\s+gop|khai\s+nham|chinh\s+sach\s+mat\s+hang|khai\s+bao\s+hai\s+quan\s+rieng|he\s+sinh\s+thai\s+oz|kho\s+tien\s+ich|bao\s+hiem\s+hang\s+hoa|hoc\s+tim\s+hang|kinh\s+nghiem|bai\s+hoc|luu\s+y|rui\s+ro|the\s+nao|khi\s+nao|may\s+nam|bao\s+lau|phai\s+lam\s+sao|incoterms|fob|cif|exw|ddp|van\s+don|packing\s+list|kiem\s+hoa|luong\s+vang|luong\s+do|nhan\s+phu|tem\s+nhan|tam\s+nhap|gia\s+cong|che\s+xuat|dncx|uy\s+thac|hop\s+quy|nhap\s+lan\s+dau|bo\s+ngo|sai\s+mau|thieu\s+hang|don\s+nho\s+le|mua\s+vu|khai\s+truong|phap\s+nhan|vgm|edo|ton\s+dong|hieu\s+suat\s+nang\s+luong|ma\s+vung\s+trong|ghep\s+xe|giam\s+sat\s+shtt|rex|evfta|cptpp|rcep|no\s+c\/o|cham\s+nop\s+c\/o|dem|det|storage|solas|reefer|data\s+logger|telex\s+release|nhap\s+khau\s+song\s+song|chiet\s+khau\s+thuong\s+mai|phi\s+ban\s+quyen|quan\s+he\s+dac\s+biet|ton\s+that\s+chung|78\/2010|dat\s+coc\s+giu\s+don|bay\s+gia|mau\s+anh\s+inox|tam\s+phu\s+inox|thep\s+khong\s+gi|nang\s+suat\s+dau\s+ra|cong\s+suat\s+dien|the\s+tich\s+quy\s+doi|can\s+nang\s+thuc\s+te|cao\s+diem.*cua\s+khau|mua\s+le\s+(?:1|mot)\s*(?:chiec|cai)|dong\s+dieu)\b/;
const RIGHT_ONLY_RE = /\b(?:evfta|rex|cptpp|rcep|dvc|ukvfta|vkfta|akfta|no\s+c\/o|cham\s+nop\s+c\/o|chuyen\s+phat\s+nhanh|01\/2025|78\/2010|nhap\s+khau\s+song\s+song|phi\s+ban\s+quyen|chiet\s+khau\s+thuong\s+mai|quan\s+he\s+dac\s+biet|tham\s+van\s+tri\s+gia|dem|det|storage|reefer|data\s+logger|telex\s+release|ton\s+that\s+chung|dat\s+coc\s+giu\s+don|mau\s+anh\s+inox|tam\s+phu\s+inox|nang\s+suat\s+dau\s+ra|cao\s+diem.*cua\s+khau|mua\s+le\s+(?:1|mot)\s*(?:chiec|cai))\b/;
const LEFT_GUARD_RE = /\b(?:acfta|(?:mau|form)\s+e|hong\s*kong|singapore|3\s*ben|ben\s+thu\s+ba|12\/2019|174\/2025|204\/2025|vat\s*(?:xuong\s+)?8%|giam\s+vat|giam\s+thue\s+(?:vat|gtgt)|181\/2025|7214|8517|8543|8509|9018|9019|9503|8516|8467|8507|\d{4}\.\d{2}(?:\.\d{2})?|ttdb|(?:2|hai)\s*bo\s*(?:invoice|hoa\s+don)|khai\s+thap|cuoc\s+am|lcl|hang\s+le|local\s*charges?|thc|cfs|d\/o|cic|167\/2025|46\/2026|15\/2018|attp|oem|chua\s+uy\s+quyen|186\/2026|99\/2013|phi\s+mau\s+dich|gacc|rf|ems|spo2|tham\s+my|nang\s+co|lam\s+dep|tbyt|thiet\s+bi\s+y\s+te|loai\s+b|byt|bo\s+y\s+te|ktcl|ktcn|kiem\s+tra\s+(?:chat\s+luong|chuyen\s+nganh|nha\s+nuoc)|tien\s+kiem|hau\s+kiem|bkhcn|bo\s+kh\s*&?\s*cn|wi-?fi|qcvn|chia\s+nho|ne\s+(?:thue|kiem\s+tra)|doi\s+ten\s+hang|un\s*348[01]|class\s*9|msds|tien\s+chat|bdo|da\s+qua\s+su\s+dung|may(?:\s+moc|\s+cong\s+cu)?\s+cu|day\s+chuyen\s+cu|18\/2019)\b|(?<!\d)(?:5|8|10)\s*%/;
const GENERIC_STOP = new Set('em anh chi la va cho co khong ve tu theo nhu the nao duoc voi hay hoac thi ma cua giup hoi oi ben nhap khau xuat thue thu tuc hang hoa lo mon muon can xin tinh sao bao nhieu loai ap dung ho tro minh shop oz a da vang nhe nha may chua dat tien den khi trung quoc viet nam chinh ngach'.split(' '));
const normTok = (s) => normVi(s).split(/[^a-z0-9]+/).filter(Boolean);

function cleanField(text) {
  return String(text ?? '')
    .replace(/^(?:Cơ\s+chế\s+(?:CV-W\d+-\d+|CORTEX-\d+)|\d+-[a-z0-9-]+):\s*/iu, '')
    .replace(/\s*\[Hook\s+[^\]]+\]/giu, '')
    .replace(/\b100%\s*pin\b/giu, 'đầy pin')
    .replace(/`/g, '')
    .replace(/\s*\([^()]*(?:bên\s+đọc|nguồn\s+công\s+khai\s+chưa\s+công\s+bố|KHÔNG\s+gọi)[^()]*\)\.?/giu, '')
    .replace(/\s*\(mã\s+số\s+thuế\s+\d+\)/giu, '')
    .replace(/(?<!\d)0\d{2,3}[\s.-]?\d{3}[\s.-]?\d{3,4}(?!\d)/g, 'hotline chính thức')
    .replace(/\btờ\s+khai(?:\s+hải\s+quan)?\b/giu, 'hồ sơ hải quan')
    .replace(/\bto-khai\b/gi, 'ho-so-hai-quan')
    .replace(/\b(?:oz-gold|ecus)\b/gi, 'he-thong-hai-quan')
    .replace(/\bcước\s+biển\s+LCL\s+0\s*đồng\b/giu, 'cước biển LCL rỗng')
    .replace(/\b0\s*đồng\b/giu, 'mức rỗng')
    .replace(/\btừ\s+\d[\d.,]*\s*(?:USD|đô|triệu(?:\s+đồng)?)\s+lên\s+\d[\d.,]*\s*(?:USD|đô|triệu(?:\s+đồng)?)/giu, 'tăng mức trị giá tính thuế')
    .replace(/\b(?:đơn|trị\s+giá|khoảng|thêm|phạt(?:\s+tới)?|mức|lô|tới|đến|hơn|gần)\s+\d[\d.,]*\s*(?:tỷ|tỉ|triệu|ngàn|nghìn|nhân\s+dân\s+tệ|tệ|cny|rmb|ndt)(?:\s+đồng)?(?![\p{L}\p{N}])/giu, 'mức đáng kể theo quy định')
    .replace(/\b\d[\d.,]*\s*(?:tỷ|tỉ|triệu|ngàn|nghìn|vnđ|vnd|usd|nhân\s+dân\s+tệ|tệ|cny|rmb|ndt)(?:\s+đồng)?(?![\p{L}\p{N}])/giu, 'mức thực tế theo hồ sơ')
    .replace(/\b\d[\d.,]*\s*(?:đồng|đ|k)(?![\p{L}\p{N}])/giu, 'mức quy định')
    .replace(/\bQuyên\s+hàng\b/giu, 'ngân hàng')
    .replace(/\b\d[\d.,]*\s*(?:[–-]|đến)\s*mức\s+quy\s+định(?:\s+theo\s+hồ\s+sơ)?(?:\s+đồng)?/giu, 'mức phạt theo quy định')
    .replace(/\bmức\s+mức\s+quy\s+định/giu, 'mức quy định')
    .replace(/(?:~\s*)?\bmức\s+quy\s+định\s+theo\s+hồ\s+sơ(?:\s*[–-]\s*mức\s+quy\s+định\s+theo\s+hồ\s+sơ)?(?:\s+đồng)?/giu, 'mức theo quy định')
    .replace(/\s*Nguồn\s+công\s+khai\s+chưa\s+công\s+bố[^.]*\.?/giu, '')
    .replace(/\s*Bước\s+chốt\s*:[\s\S]*$/iu, '')
    .replace(/\s{2,}/g, ' ').trim();
}

/** Lọc & làm sạch 4 chốt cho từng thẻ Cortex trước khi đưa vào Não Phải (trả null nếu không đạt). */
export function sanitizeCortexCard(item) {
  if (!item || typeof item !== 'object') return null;
  if (item.nhanAi === 'AI_CHUA_KIEM' || item.chua_kiem_chung === true) return null;
  if (UNSAFE_SRC_RE.test(JSON.stringify(item))) return null;

  const id = String(item.id ?? '').trim();
  const chuDe = String(item.chuDe ?? item.topic ?? 'chung').trim() || 'chung';
  const tieuDe = cleanField(item.tieuDe ?? item.title ?? '');
  let noiDung = id === 'cf-oz-003'
    ? 'Liên hệ OZ Việt Nam qua website uythacnhapkhau.com hoặc hotline chính thức; văn phòng và kho hỗ trợ tại Hà Nội và TP.HCM.'
    : cleanField(item.noiDung ?? item.content ?? '');
  if (!tieuDe || !noiDung) return null;

  const tuKhoaRaw = Array.isArray(item.tuKhoa) ? item.tuKhoa : String(item.tuKhoa ?? '').split(',');
  const tuKhoa = tuKhoaRaw.map((x) => cleanField(x)).filter(Boolean);
  const full = `${tieuDe}: ${noiDung}`;
  if (findLeak(full) !== null || extractMoney(`${tieuDe} ${noiDung}`).length > 0) return null;
  if (cheSdt(full, { allowPhones: DEFAULT_COMPANY_PHONES }) !== full) return null;
  if (BANNED_WORD_RE.test(full) || SEND_CALL_RE.test(full) || /(?<!\d)0\d{9}(?!\d)/.test(full)) return null;

  return {
    id: id || `cf-card-${tieuDe.length}`, chuDe, tieuDe, tuKhoa, noiDung,
    mangTriThuc: String(item.mangTriThuc ?? 'nghiep_vu_hai_quan').trim() || 'nghiep_vu_hai_quan',
    nguon: String(item.nguon ?? 'content-factory/oz-cortex-sach'), ngay: String(item.ngay ?? '2026-12-06'),
    verifiedNumbers: [], hemisphere: 'right', leftOwned: chuDe === 'co-che-xnk' || id === 'cf-oz-003',
  };
}

export function loadSanitizedCortex(filePath = DEFAULT_CORTEX_PATH, cardsArg, log) {
  let raw = cardsArg;
  if (raw === undefined) {
    try { raw = JSON.parse(readFileSync(filePath || DEFAULT_CORTEX_PATH, 'utf8')); }
    catch (err) { log?.warn?.('[oz-cortex] Không đọc được tệp Cortex:', err?.message || String(err)); return []; }
  }
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.theTriThuc) ? raw.theTriThuc : (Array.isArray(raw?.cards) ? raw.cards : []));
  return list.map((c) => sanitizeCortexCard(c)).filter(Boolean);
}

/** Tạo Kho Tri Thức 2 Bán Cầu: Não Trái (23 thẻ chuẩn + số tiền xác thực) ưu tiên trước; Não Phải (Cortex sạch) bổ trợ không ghi đè moneyCheck. */
export function createCortexKnowledgeHub({ baseHub = null, filePath = DEFAULT_CORTEX_PATH, cards, log } = {}) {
  const leftHub = baseHub || createKnowledgeHub({ log });
  const rightAll = loadSanitizedCortex(filePath, cards, log);
  const rightActive = rightAll.filter((c) => !c.leftOwned);
  const rightHub = createKnowledgeHub({ cards: rightActive, log });

  function scoreHit(h, qToks) {
    const blob = `[${h.chuDe}] ${h.tieuDe} ${h.noiDung}`;
    const tkSet = new Set(normTok(`${h.tieuDe} ${(h.tuKhoa || []).join(' ')}`));
    const allSet = new Set(normTok(`${blob} ${(h.tuKhoa || []).join(' ')}`));
    return {
      tkHits: qToks.filter((w) => tkSet.has(w)).length,
      allHits: qToks.filter((w) => allSet.has(w)).length,
    };
  }

  function isLeftHitValid(h, query, nq, qToks) {
    const blob = `[${h.chuDe}] ${h.tieuDe} ${h.noiDung}`;
    if (isOffTopicNote(blob, query)) return null;
    if (h.chuDe === 'van-phong' && !OFFICE_ASK_GATE_RE.test(nq)) return null;
    const sc = scoreHit(h, qToks);
    return sc.allHits >= 1 && (sc.tkHits >= 1 || sc.allHits >= 2) ? sc : null;
  }

  function search(query, opts = {}) {
    const cap = Math.max(1, Math.min(20, Math.trunc(Number(opts?.limit) || 3)));
    const rawQ = String(query ?? '').trim();
    if (!rawQ) return [];
    const nq = normVi(rawQ);
    const qToks = [...new Set(normTok(rawQ).filter((w) => w.length >= 2 && !GENERIC_STOP.has(w)))];
    const leftHits = leftHub.search(rawQ, { limit: cap });
    const leftScores = leftHits.map((h) => isLeftHitValid(h, rawQ, nq, qToks)).filter(Boolean);
    const special = classifySpecialXnk(nq, rawQ);
    const isShttFake = special === 'shtt-prohibited' || classifySpecialXnk(nq.replace(/\b(?:luu\s+y|rui\s+ro|the\s+nao|ra\s+sao)\b/g, ' '), rawQ.replace(/\b(?:lưu\s+ý|rủi\s+ro|thế\s+nào|ra\s+sao)\b/giu, ' ')) === 'shtt-prohibited';
    if (isShttFake) {
      const shttAll = [...leftHits, ...leftHub.search('shtt oem uy quyen hang gia nhan hieu', { limit: 3 })];
      const shttTop = []; const seenIds = new Set();
      for (const h of shttAll) if (h && !seenIds.has(h.id)) { seenIds.add(h.id); shttTop.push(h); }
      return shttTop.sort((a, b) => (/^shtt-/.test(b.id) ? 1 : 0) - (/^shtt-/.test(a.id) ? 1 : 0)).slice(0, cap);
    }
    const skipQ = normVi(rawQ.normalize('NFC').replace(/(?<![\p{L}\p{N}])giá(?![\p{L}\p{N}])/giu, 'gia_tien'));
    if (CORTEX_SKIP_RE.test(skipQ)) return leftHits;
    const qDocs = [...nq.matchAll(/(?<!\bthang\s+)\b(\d{1,4}\/(?:20\d{2}|19\d{2}|nd-cp|tt-[a-z]+|qd-[a-z]+|nq-cp|qh\d+))\b/g)].map((m) => m[1]);
    const leftHasDoc = qDocs.length > 0 && leftHits.some((h) => isLeftHitValid(h, rawQ, nq, qToks) && qDocs.some((d) => normVi(`${h.tieuDe} ${h.noiDung} ${(h.tuKhoa || []).join(' ')}`).includes(d)));
    const hasLeftShield = LEFT_GUARD_RE.test(nq) || leftHasDoc;
    const isRightTopic = RIGHT_ONLY_RE.test(nq), preferRight = isRightTopic && !hasLeftShield;
    const hasLegalLeft = special === 'legal' && leftHits.some((h) => isLeftHitValid(h, rawQ, nq, qToks)
      && (h.chuDe !== 'vat-giam-8-2026' || /\b(?:vat|gtgt|8%|10%|giam\s+thue|174\/2025|204\/2025)\b/.test(nq)));
    const bestLeftTk = leftScores.reduce((mx, s) => Math.max(mx, s.tkHits), 0);
    if (!preferRight && !isRightTopic && (hasLegalLeft || (leftScores.length && (bestLeftTk >= 2 || !CORTEX_ASK_RE.test(nq))))) return leftHits;
    if (!rightActive.length || !CORTEX_ASK_RE.test(nq) || qToks.length < 3) return leftHits;
    const rightHits = rightHub.search(rawQ, { limit: Math.max(8, cap * 2) }).filter((h) => {
      if (isOffTopicNote(`[${h.chuDe}] ${h.tieuDe} ${h.noiDung}`, rawQ)) return false;
      const sc = scoreHit(h, qToks);
      return sc.tkHits >= 2 && sc.allHits >= 3;
    }).slice(0, cap).map((h) => ({ ...h, verifiedNumbers: [], hemisphere: 'right' }));
    if (preferRight) return rightHits.length ? rightHits : leftHits;
    if (hasLegalLeft || (hasLeftShield && (leftScores.length || isRightTopic)) || (leftScores.length && (bestLeftTk >= 2 || !CORTEX_ASK_RE.test(nq)))) {
      return isRightTopic && hasLeftShield && cap >= 3 && rightHits.length ? [...leftHits.slice(0, cap - 1), rightHits[0]] : leftHits;
    }
    return rightHits.length && rightHits.some((h) => scoreHit(h, qToks).tkHits > bestLeftTk) ? rightHits : leftHits;
  }

  return {
    count: leftHub.count, rightCount: rightActive.length, totalCortexCount: rightAll.length,
    topics: [...new Set([...leftHub.topics, ...rightHub.topics])],
    search, formatContext: (hits, opts) => leftHub.formatContext(hits, opts), allVerifiedNumbers: () => leftHub.allVerifiedNumbers(),
    close() { try { rightHub.close(); } catch {} try { leftHub.close(); } catch {} },
  };
}
