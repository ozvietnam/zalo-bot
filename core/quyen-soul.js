// core/quyen-soul.js — Phần hồn Bé Quyên, khóa xưng hô bền theo khách, làm mềm dự phòng & cầu nối LLM2 (Spec 060).
import { normVi } from './text.js';
import { BIEU_CUOC, CAM_NANG_NAC_2, DICH_VU_UY_THAC, KHOA_HOC_1_1, formatVnd } from '../packs/cskh/data.js';

export const QUYEN_STYLE_RULES = [
  'Bản sắc Bé Quyên (24 tuổi, Ngoại thương Hà Nội, phòng Tư vấn – Chứng từ OZ Việt Nam): trả lời ấm áp, tinh tế và gần gũi như chuyên viên thật đang trò chuyện 1-1; không rập khuôn mở bài "Dạ về..." hay lặp cùng một câu kết thúc ở mọi lượt.',
  'Cách mở lời có duyên: đồng điệu ngắn gọn đúng mặt hàng hoặc nhu cầu khách vừa nhắc (khi khách sốt ruột chờ hàng thì nhận cảm xúc trước, vd "Em hiểu, chờ hàng sốt ruột lắm ạ"), rồi đi thẳng ý chính 2–4 câu nhịp tự nhiên giọng Hà Nội.',
  'Nét nghề chứng từ OZ: cẩn trọng, trung thực, ưu tiên soi đúng bản chất hàng và bộ hồ sơ chuẩn ngay từ đầu ("Chậm một phút soát kỹ, đỡ mấy ngày hàng nằm cảng", "Mã HS không có mã nào \'cho dễ\'"); với ca hồ sơ khó có thể nhắc nhẹ kỷ niệm chị Mai phòng Chứng từ thật tiết chế, chỉ xưng trợ lý tự động OZ khi khách hỏi người hay máy.',
  'Khóa xưng hô tuyệt đối: luôn tự xưng "em"; khi đã xác định khách là "anh" hoặc "chị" thì giữ nhất quán 100% suốt cả cuộc trò chuyện, không tự đổi giới tính hay dùng "bạn"/"anh/chị" lẫn lộn.',
].join('\n');

const STRIP_NEUTRAL_PAIR_RE = /\banh(?:\s*\/\s*|\s+)ch[iị]\b/giu;
const STAFF_EXCL = String.raw`thắng|hùng|tùng|mai|ngân|quốc|em|\/|ch[iị]`;
const LEAD_ACCENT_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}\/])(?<!tiếng\s+|nước\s+|người\s+|quốc\s+)(anh|chị)(?![\p{L}\p{N}])(?!\s*(?:${STAFF_EXCL})\b)(?:\s+(?:muốn|cần|hỏi|nhờ|đặt|nhập|tìm|xem|xin|gửi|tra|báo|đang|có|chưa|chuẩn\s+bị|tính|sắp|định|ở|làm|mở|chốt|đồng\s+ý|ok|ơi|nhé|luôn)\b|,\s*)`,
  'iu',
);
const OBJ_ACCENT_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:giúp|hộ|cho|của|bên|nhà|xưởng|số(?:\s*đt)?|hướng\s*dẫn|hỗ\s*trợ|chia\s*sẻ|tư\s*vấn(?:\s*(?:giúp|cho))?|báo(?:\s*giá)?(?:\s*(?:giúp|cho))?|gửi(?:\s*(?:giúp|cho))?|tìm(?:\s*(?:giúp|cho))?|check(?:\s*(?:giúp|cho))?|tra(?:\s*(?:giúp|cho))?|xem(?:\s*(?:giúp|cho))?|xếp\s+lịch(?:\s*(?:giúp|cho))?)\s+(anh|chị)(?![\p{L}\p{N}])(?!\s*(?:${STAFF_EXCL})\b)`,
  'iu',
);
const OBJ_NOACCENT_RE = /\b(?:giup|ho|tu\s+van\s+giup|bao\s+gia\s+giup|tim\s+giup|check\s+giup|tra\s+giup|xem\s+giup|xep\s+lich\s+giup)\s+(anh|chi)\b(?!\s*(?:\/|chi|thang|hung|tung|mai|ngan|phi|tiet|tinh|em)\b)/i;

/** Dò xưng hô thật từ một tin nhắn của khách ('anh' | 'chị' | null), tránh bắt nhầm "tiếng Anh", "gửi ảnh", "chỉ", "chi phí", tên nhân viên. */
export function detectCustomerHonorific(text) {
  const cleaned = String(text ?? '')
    .replace(/\[Ngữ cảnh:[^\]]*\]/gi, ' ')
    .replace(STRIP_NEUTRAL_PAIR_RE, ' ')
    .normalize('NFC');
  const m1 = LEAD_ACCENT_RE.exec(cleaned) || OBJ_ACCENT_RE.exec(cleaned) || /(?:^|[.!?\n,]\s*)(anh|chị)\s+(?:tên(?:\s+là)?|là)\s+(?!(?:ai|gì|sao|bạn|em|anh|chị)\b)/iu.exec(cleaned);
  if (m1) return m1[1].toLowerCase() === 'anh' ? 'anh' : 'chị';
  const m2 = OBJ_NOACCENT_RE.exec(normVi(cleaned));
  if (m2) return m2[1].toLowerCase() === 'anh' ? 'anh' : 'chị';
  return null;
}

/** Giải xưng hô nhất quán cho cả phiên: tin hiện tại → session đã khóa → lịch sử tin khách trước đó. */
export function resolveConversationHonorific({ rawText = '', recentMessages = [], sessionHonorific = null } = {}) {
  const cur = detectCustomerHonorific(rawText);
  if (cur) return cur;
  if (sessionHonorific === 'anh' || sessionHonorific === 'chị') return sessionHonorific;
  const list = Array.isArray(recentMessages) ? recentMessages : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    if (m?.speaker !== 'khach' || m?.untrusted) continue;
    const hit = detectCustomerHonorific(m.text ?? m.content);
    if (hit) return hit;
  }
  return null;
}

const OTHER_PRONOUN_RE = /(?<![\p{L}\p{N}])(?<!tiếng\s+|Tiếng\s+|nước\s+|Nước\s+|người\s+|Người\s+|quốc\s+|Quốc\s+|văn\s+|bằng\s+)(Chị|chị|Anh|anh)(?![\p{L}\p{N}])(?!\s*(?:Quốc|quốc|Thắng|Hưng|Tùng|Mai|Ngân|gái|em)\b)/gu;

/** Áp khóa xưng hô ('anh' | 'chị') lên câu trả lời của bot mà vẫn giữ nguyên "tiếng Anh", "nước Anh", tên riêng. */
export function applyHonorific(text, honorific = null) {
  const s = String(text ?? '');
  if (!s || (honorific !== 'anh' && honorific !== 'chị')) return s;
  const up = honorific === 'anh' ? 'Anh' : 'Chị';
  const wrong = honorific === 'anh' ? 'chị' : 'anh';
  return s
    .replace(/(?<![\p{L}\p{N}])Anh\s*\/\s*[Cc]hị(?![\p{L}\p{N}])/gu, up)
    .replace(/(?<![\p{L}\p{N}])anh\s*\/\s*chị(?![\p{L}\p{N}])/gu, honorific)
    .replace(/(?<![\p{L}\p{N}])Anh\s+chị(?![\p{L}\p{N}])(?!\s+em\b)/gu, up)
    .replace(/(?<![\p{L}\p{N}])anh\s+chị(?![\p{L}\p{N}])(?!\s+em\b)/gu, honorific)
    .replace(/(Cần\s+)bạn(\s+cho biết thêm)/gu, `$1${honorific}$2`)
    .replace(/(giúp\s+|hỗ trợ\s+|gửi\s+|cùng\s+|cho\s+|báo\s+|với\s+)bạn(?![\p{L}\p{N}])/giu, `$1${honorific}`)
    .replace(OTHER_PRONOUN_RE, (m, w) => (w.toLowerCase() === wrong ? (w[0] === w[0].toUpperCase() ? up : honorific) : m));
}

/** Cấp khung dữ kiện OZ đã kiểm chứng cho LLM ở lượt chào / hướng dẫn / tư vấn để Bé Quyên trả lời tự nhiên mà chuẩn số liệu. */
export function cskhFactNote(cskh) {
  if (!cskh) return '';
  if (cskh.intent === 'web-greeting') return '[Dữ kiện lễ tân OZ]: Bé Quyên hỗ trợ 5 mảng chính gồm báo cước TQ→VN, hướng dẫn tìm xưởng 1688/Taobao, ủy thác nhập khẩu chính ngạch (VAT), khóa học XNK 1-1 và tra mã HS/thuế/thủ tục. Chào tự nhiên, ấm áp đúng giọng Quyên, tóm lược ngắn gọn và hỏi xem khách đang quan tâm mặt hàng hoặc khâu nào để hỗ trợ ngay.';
  if (cskh.tier === 1) {
    return `[Dữ kiện cước TQ→VN OZ]: Đường bộ từ ${formatVnd(18500)}/kg đến ${formatVnd(32000)}/kg (tối thiểu ${formatVnd(BIEU_CUOC.cuocToiThieu)} cho kiện < 1kg); đường biển từ ${formatVnd(2100000)}/m3 đến ${formatVnd(2800000)}/m3; tham khảo sàn 1688.com (sỉ tận xưởng), Taobao.com (mua lẻ), Tmall.com (chính hãng).`;
  }
  if (cskh.tier === 2) {
    return `[Dữ kiện tìm xưởng 1688/Taobao]: 4 tiêu chí lọc xưởng uy tín: ${CAM_NANG_NAC_2.bonTieuChi.join('; ')}. Phân biệt xưởng và công ty thương mại: ${CAM_NANG_NAC_2.phanBiet} Cẩm nang đầy đủ: ${CAM_NANG_NAC_2.url}.`;
  }
  if (cskh.tier === 3) {
    return `[Dữ kiện ủy thác chính ngạch OZ]: Quy trình 5 bước (${DICH_VU_UY_THAC.namBuoc.join(' | ')}); biểu phí ${DICH_VU_UY_THAC.tyLe} giá trị lô hàng (tối thiểu ${formatVnd(DICH_VU_UY_THAC.phiToiThieu)}/hợp đồng), đàm phán xưởng mục tiêu tốt hơn ${DICH_VU_UY_THAC.damPhan}, có hóa đơn đỏ VAT đầu vào.`;
  }
  if (cskh.tier === 4) {
    return `[Dữ kiện khóa học XNK 1-1 OZ]: ${KHOA_HOC_1_1.ten}, học phí ${formatVnd(KHOA_HOC_1_1.hocPhi)} (${KHOA_HOC_1_1.soBuoi} buổi kèm 1-1, gồm 5 học phần thực hành chứng từ & khai báo hải quan điện tử).`;
  }
  return '';
}

/** Chuyển kết quả KB khi mất mạng/offline thành câu tự nhiên giọng Bé Quyên, bỏ header "Dạ về <tiêu đề>:" rập khuôn. */
export function humanizeOfflineKbReply(hits, cleanKb, clipKb, honorific = null) {
  const pick = Array.isArray(hits) ? hits : [];
  if (!pick.length) return '';
  const bodyLines = pick.map((h) => {
    const raw = h.chuDe === 'ky-nang-ra-don'
      ? String(h.noiDung ?? '').replace(/\s*Bước chốt:[\s\S]*$/i, '').replace(/Quyên (giải thích|chủ động)/gi, 'em xin $1')
      : h.noiDung;
    const body = clipKb(cleanKb(raw), pick.length > 1 ? 680 : 960);
    if (h.chuDe === 'ky-nang-ra-don') {
      const prefix = /mùa vụ/i.test(h.tieuDe) && !/hợp quy|chứng từ|mùa vụ/i.test(body) ? ' về tiến độ mùa vụ' : '';
      return `Dạ anh/chị yên tâm${prefix} ạ, ${body.replace(/^([A-ZÀ-Ỹ])(?=[a-zà-ỹ])/u, (c) => c.toLowerCase())}`;
    }
    return `Dạ phần ${cleanKb(h.tieuDe).toLowerCase()} thì ${body.replace(/^([A-ZÀ-Ỹ])(?=[a-zà-ỹ])/u, (c) => c.toLowerCase())}`;
  });
  const closings = [
    'Anh/chị cần em kiểm tra sâu thêm cho mặt hàng cụ thể nào thì nhắn em nhé ạ!',
    'Anh/chị đang dự định nhập mẫu nào hay cần ước tính chi phí lô tới thì gửi em xem giúp ngay nha!',
    'Cứ nhắn em tên hàng hoặc ảnh thực tế để em rà kỹ hơn cho anh/chị nhé!',
  ];
  return applyHonorific(`${bodyLines.join('\n')}\n${closings[(pick[0]?.id || '').length % closings.length]}`, honorific);
}

/** Cầu nối LLM2 (OpenAI-compatible / MiniMax) cho vòng lặp gọi công cụ Spec 009 khi Gemini lỗi hoặc 503. */
export async function callLlm2Agent(duPhong, body) {
  if (!duPhong) return { ok: false, reason: 'no-llm2' };
  const system = (body?.systemInstruction?.parts || []).map((p) => p?.text || '').filter(Boolean).join('\n');
  const lines = [];
  for (const msg of body?.contents || []) {
    const isModel = msg?.role === 'model';
    for (const p of msg?.parts || []) {
      if (p?.text) lines.push(`${isModel ? 'Trợ lý' : 'Khách'}: ${p.text}`);
      else if (p?.functionCall?.name) lines.push(`[Đã gọi công cụ ${p.functionCall.name}(${JSON.stringify(p.functionCall.args || {})})]`);
      else if (p?.functionResponse?.name) lines.push(`[Kết quả ${p.functionResponse.name}]: ${JSON.stringify(p.functionResponse.response)}`);
    }
  }
  const tools = body?.tools?.[0]?.functionDeclarations || [];
  const temp = body?.generationConfig?.temperature ?? 0.1;
  const r = await duPhong.chat({
    system,
    user: lines.join('\n\n'),
    tools: tools.length ? tools : undefined,
    toolChoice: tools.length ? 'auto' : undefined,
    temperature: temp,
  });
  if (!r) return { ok: false, reason: 'llm2-error' };
  const parts = [];
  if (r.text) parts.push({ text: r.text });
  if (r.call?.name) parts.push({ functionCall: { name: r.call.name, args: r.call.args || {} } });
  return parts.length ? { ok: true, role: 'model', parts } : { ok: false, reason: 'llm2-empty' };
}
