// core/quyen-wit.js — Van hài hước theo cảm xúc (Affect-Gated Wit), Kho câu duyên Bé Quyên & Phản xạ <5ms (Spec 062 / Issue #376).
import { normVi } from './text.js';
import { applyHonorific, resolveConversationHonorific } from './quyen-soul.js';

export const QUYEN_WIT_BANK = Object.freeze([
  Object.freeze({ id: 'wit-luong-xanh', tag: 'casual', topics: ['casual', 'shipping'], text: 'Hàng thông tin rõ ràng thế này xử lý hồ sơ nhanh gọn lắm anh/chị nhé!' }),
  Object.freeze({ id: 'wit-chua-soi', tag: 'hs', topics: ['hs', 'curious'], text: 'Chậm một nhịp soi kỹ bản chất hàng ngay từ đầu, đỡ mấy ngày hàng nằm cảng đợi giải trình anh/chị ạ.' }),
  Object.freeze({ id: 'wit-chi-mai', tag: 'hs', topics: ['hs', 'curious'], text: 'Ca này giống hệt ca chị Mai phòng Chứng từ hay dặn em: mã HS không có mã nào cho dễ, cứ đúng luật mà đi cho nhẹ đầu!' }),
  Object.freeze({ id: 'wit-tem-nhan', tag: 'hs', topics: ['hs', 'curious'], text: 'Nhãn mác với thông số chuẩn chỉ ngay từ xưởng là khâu thông quan nhẹ tênh như đi dạo luôn anh/chị ạ.' }),
  Object.freeze({ id: 'wit-cuoc-ve', tag: 'shipping', topics: ['shipping', 'casual'], text: 'Đóng kiện chắc chắn ngay từ đầu kho Trung Quốc, về tới tay anh/chị đẹp như lúc mới xuất xưởng luôn ạ.' }),
  Object.freeze({ id: 'wit-ho-so-sach', tag: 'curious', topics: ['curious', 'hs'], text: 'Bộ hồ sơ ngay ngắn từ bước đầu thì qua cửa hải quan êm ru, anh/chị chỉ việc kê cao gối chờ hàng về kho thôi ạ.' }),
  Object.freeze({ id: 'wit-chao-am', tag: 'casual', topics: ['casual'], text: 'Gặp anh/chị hỏi đúng trọng tâm thế này em Quyên tra một nhoáng là ra hết đường đi nước bước ngay ạ!' }),
  Object.freeze({ id: 'wit-kiem-hoa', tag: 'hs', topics: ['hs', 'shipping'], text: 'Chuẩn bị đủ chứng từ ngay từ lúc bốc hàng thì kể cả gặp kiểm hóa cũng cười tươi bước qua anh/chị nhé.' }),
  Object.freeze({ id: 'wit-co-chuan', tag: 'curious', topics: ['curious', 'hs'], text: 'Giấy chứng nhận xuất xứ soi kỹ từng ô trước khi phát hành, khỏi lo tới cảng lại thấp thỏm chờ sửa từng dòng ạ.' }),
  Object.freeze({ id: 'wit-ca-fe-cang', tag: 'casual', topics: ['casual', 'shipping'], text: 'Khâu giấy tờ để em gánh hộ, anh/chị cứ thư thả lo bán hàng cho thật chạy nhé ạ!' }),
]);

const FRUSTRATED_RE = /\b(?:khieu\s+nai|mop\s+vo|vo\s+hang|hu\s+hong|mat\s+hang|den\s+bu|boi\s+thuong|dai\s+dong|cham\s+chap|chua\s+tra\s+loi|buc\s+minh|that\s+vong|te\s+qua|gap\s+nhan\s+vien|gap\s+nguoi|noi\s+chuyen\s+voi\s+nguoi|chan\s+qua)\b/;
const URGENT_RE = /\b(?:ket\s+cang|giu\s+hang|tam\s+giu|tich\s+thu|luong\s+do|kiem\s+hoa|rot\s+tau|tre\s+tau|gap\s+lam|khan\s+cap|can\s+gap|nhanh\s+giup|sap\s+chot|bi\s+phat|xu\s+phat)\b/;
const CURIOUS_RE = /\b(?:ma\s+hs|hs\s*code|hscode|thue|thu\s+tuc|giay\s+phep|ktcl|ktcn|cuoc|1688|taobao|uy\s+thac|c\/o|form\s*e|shtt|cbpg|van\s+chuyen|bao\s+gia|kiem\s+tra|phan\s+loai|bao\s+nhieu|nhu\s+the\s+nao)\b|\b\d{4}(?:\.\d{2}){1,2}\b|\b\d{6,8}\b/;
const RISK_TEXT_RE = /\b(?:shtt|hang\s+gia|hang\s+nhai|fake|replica|rep\s*1|sieu\s+cap|tien\s+chat|butanediol|bdo|cam\s+nhap|hang\s+cam|xu\s+phat|bi\s+phat|khai\s+thap|under[\s-]*invoice|doi\s+te|cho\s+den|ngoai\s+ngan\s+hang|hai\s+bo\s+hoa\s+don|2\s+bo\s+invoice|nhan\s+hieu|thuong\s+hieu|bao\s+ho\s+doc\s+quyen|so\s+huu\s+tri\s+tue|gucci|louis\s+vuitton|chanel|hermes|dior|prada|rolex|nike|adidas|puma|apple|iphone|samsung|sony|honda|yamaha|dyson|vinfast|xiaomi)\b/;
const RISK_NOTE_RE = /\b(?:shtt-prohibited|shtt-oem|hoa-chat-tien-chat|che-tai-nd169|169\/2026|186\/2026|thanh-toan-chinh-ngach|tri-gia-hq)\b/i;

/** Dò cảm xúc khách hàng 0-LLM (<1ms): 'urgent' | 'frustrated' | 'curious' | 'casual'. */
export function detectAffectState(text, { chuyenNguoi = false } = {}) {
  const n = normVi(text);
  if (URGENT_RE.test(n)) return 'urgent';
  if (chuyenNguoi || FRUSTRATED_RE.test(n)) return 'frustrated';
  if (CURIOUS_RE.test(n)) return 'curious';
  return 'casual';
}

/** Kiểm tra dấu hiệu pháp lý nhạy cảm / SHTT hàng giả / xử phạt để tắt hài hước. */
export function hasSeriousLegalOrShttRisk(text, knowledgeNotes = []) {
  const n = normVi(text);
  if (RISK_TEXT_RE.test(n)) return true;
  const list = Array.isArray(knowledgeNotes) ? knowledgeNotes : [knowledgeNotes];
  return list.some((note) => RISK_NOTE_RE.test(normVi(String(note || ''))));
}

/** Van điều tiết hài hước: trả 0 khi gấp/bực/bậc chứng minh <8/còn AI chưa kiểm/rủi ro pháp lý/chuyển người; 1 khi an toàn. */
export function computeWitLevel({
  text = '',
  knowledgeNotes = [],
  affectState = null,
  bacDaChungMinh = 10,
  hasRiskLegal = null,
  chuyenNguoi = false,
  boChuaKiem = false,
} = {}) {
  const affect = affectState || detectAffectState(text, { chuyenNguoi });
  if (affect === 'urgent' || affect === 'frustrated') return 0;
  if (chuyenNguoi || boChuaKiem) return 0;
  if (Number.isFinite(Number(bacDaChungMinh)) && Number(bacDaChungMinh) < 8) return 0;
  const risk = hasRiskLegal !== null ? Boolean(hasRiskLegal) : hasSeriousLegalOrShttRisk(text, knowledgeNotes);
  return risk ? 0 : 1;
}

/** Rút 1 câu duyên từ kho QUYEN_WIT_BANK với cửa sổ chống lặp 10 lượt và áp khóa xưng hô. */
export function pickQuyenWit({ recentIds = [], topic = 'casual', honorific = null } = {}) {
  const windowIds = Array.isArray(recentIds) ? recentIds.slice(-10) : [];
  const used = new Set(windowIds);
  const avail = QUYEN_WIT_BANK.filter((item) => !used.has(item.id));
  const pool = avail.length ? avail : QUYEN_WIT_BANK;
  const picked = pool.find((item) => item.topics.includes(topic)) || pool[0];
  const nextIds = [...windowIds.filter((id) => id !== picked.id), picked.id].slice(-10);
  return {
    id: picked.id,
    text: applyHonorific(picked.text, honorific),
    recentIds: nextIds,
  };
}

/** Dựng gợi ý giọng điệu & ví von sạch số liệu cho Receptionist/Talker (0 chứa chữ số hay thẻ kỹ thuật). */
export function buildWitPromptHint({
  text = '',
  knowledgeNotes = [],
  recentWitIds = [],
  honorific = null,
  bacDaChungMinh = 10,
  chuyenNguoi = false,
  boChuaKiem = false,
} = {}) {
  const affectState = detectAffectState(text, { chuyenNguoi });
  const witLevel = computeWitLevel({ text, knowledgeNotes, affectState, bacDaChungMinh, chuyenNguoi, boChuaKiem });
  const windowIds = Array.isArray(recentWitIds) ? recentWitIds.slice(-10) : [];
  if (witLevel === 0) {
    return {
      affectState,
      witLevel: 0,
      selectedWitId: null,
      nextRecentWitIds: windowIds,
      promptHint: 'Tình huống cần sự trang trọng và đồng cảm cao: ưu tiên trấn an ngắn gọn, đi thẳng vào giải pháp chuẩn luật, tuyệt đối không pha trò.',
    };
  }
  const topic = /\b(?:cuoc|van chuyen|1688|taobao|cang)\b/.test(normVi(text)) ? 'shipping'
    : (/\b(?:ma hs|thue|thu tuc|giay phep|c\/o)\b/.test(normVi(text)) ? 'hs' : (affectState === 'curious' ? 'curious' : 'casual'));
  const picked = pickQuyenWit({ recentIds: windowIds, topic, honorific });
  return {
    affectState,
    witLevel: 1,
    selectedWitId: picked.id,
    nextRecentWitIds: picked.recentIds,
    promptHint: `Tình huống thoải mái: có thể chèn tối đa một câu ví von duyên dáng nghề chứng từ thật tiết chế (gợi ý âm hưởng: ${picked.text}) nhưng giữ câu trả lời ngắn gọn.`,
  };
}

/** Dựng nhịp 1 Reflex tức thì (<5ms, 0-LLM) cho cả Chat & hợp đồng ai-live-v2. */
export function buildReflexFrame({
  turnId = '',
  text = '',
  honorific = null,
  sessionHonorific = null,
  recentMessages = [],
  knowledgeNotes = [],
  bacDaChungMinh = 10,
  chuyenNguoi = false,
  boChuaKiem = false,
} = {}) {
  const detected = resolveConversationHonorific({ rawText: text, recentMessages, sessionHonorific: honorific || sessionHonorific });
  const xungHo = detected || 'anh/chị';
  const affectState = detectAffectState(text, { chuyenNguoi });
  const witLevel = computeWitLevel({ text, knowledgeNotes, affectState, bacDaChungMinh, chuyenNguoi, boChuaKiem });
  const n = normVi(text);
  let tpl = 'Dạ em Quyên nghe rõ ạ, để em kiểm tra ngay cho anh/chị nhé!';
  if (affectState === 'frustrated') {
    tpl = 'Dạ em hiểu anh/chị đang sốt ruột ạ, em rà xử lý ngay nhé!';
  } else if (affectState === 'urgent') {
    tpl = 'Dạ em nhận tin gấp rồi ạ, em xử lý ngay giúp anh/chị nhé!';
  } else if (/\b(?:cuoc|van chuyen|kg|cbm|m3|khoi)\b/.test(n)) {
    tpl = 'Dạ em rõ tuyến hàng rồi ạ, em nhẩm cước ngay cho anh/chị nhé!';
  } else if (/\b(?:ma\s+hs|hs\s*code|thue|thu\s+tuc|giay\s+phep|c\/o)\b|\b\d{4}(?:\.\d{2}){1,2}\b|\b\d{6,8}\b/.test(n)) {
    tpl = 'Dạ em nghe đây ạ, để em mở bảng tra ngay cho anh/chị nhé!';
  }
  const xhKey = xungHo === 'chị' ? 'chi' : (xungHo === 'anh' ? 'anh' : 'chung');
  return {
    phase: 'reflex',
    turnId: String(turnId || ''),
    xungHo,
    affectState,
    witLevel,
    loiMoDau: applyHonorific(tpl, detected),
    mauCacheAmThanh: `reflex_${affectState}_${xhKey}_01`,
  };
}
