// core/receptionist-brain.js — Não Lễ Tân Đa Mặt Trận: định tuyến ý định thông minh & rút gọn hiển thị WebChat (T1210).
// Không gọi gửi tin (Điều I); mọi con số tiền được kiểm chứng với evidence trước khi qua cửa moneyCheck (Điều III).
import { extractMoney, normVi } from './text.js';
import { evidenceNumbers } from './gate-decide.js';
import { redact } from './redact.js';
import { cheSdt } from './sdt.js';
import { extractPhone } from './customers.js';
import { plain, balanceTags } from '../packs/hs/style.js';
import { routeCskh, lookupChineseKeyword } from '../packs/cskh/router.js';
import { BIEU_CUOC, HOTLINE, KHOA_HOC_1_1, NAP_DIEM_500K } from '../packs/cskh/data.js';

export const VERIFIED_OZ_EVIDENCE = Object.freeze([
  BIEU_CUOC, KHOA_HOC_1_1, KHOA_HOC_1_1.hocPhi, NAP_DIEM_500K, NAP_DIEM_500K.soTien,
  18500, 25650, 28000, 32000, 35000, 2100000, 2800000, 2000000,
]);

const HS_CMD_RE = /^(?:menu|chi tiet|xem chi tiet|chi tiet day du|can cu|can cu phap ly|co so phap ly|hang moi.*)$/;
const BARE_HS_CODE_RE = /^(?:\d{4}(?:\.\d{2}){1,2}|\d{8})$/;
const EXPLICIT_HS_RE = /\b(?:ma\s+(?:so\s+)?hs|hs\s*code|hscode|phan loai ma|bieu thue|c\/o mau e|kiem tra chuyen nganh|kiem tra shtt|giai trinh ap ma)\b|(?:thong tu|nghi dinh)\s+\d+/;
const CODE_TAX_RE = /\b\d{4}(?:\.\d{2}){1,2}\b|\b\d{6,8}\b/;
const TAX_WORD_RE = /\b(thue|thu tuc|mfn|acfta|vat|nhap khau|mo ta|kiem tra|shtt)\b/;
const META_STYLE_RE = /\b(dai dong|ngan gon|ngan thoi|tom tat|nhieu chu|roi qua|kho hieu|viet dai|viet ngan|noi ngan)\b/;
const NON_HS_TOPIC_RE = /\b(van phong|dia chi|o dau|may gio|lam viec|moi tap|bat dau|buon hang|chua biet|dat the|dat qua|cao the|mac qua|re hon|giam gia|dich vu|tu khoa|1688|taobao|cam on|xin chao|tai sao|dai dong|ho tro|giao tan nha)\b/;
const SPEC_ANSWER_RE = /\b(loai|bang|go|nhua|inox|thep|sat|nhom|giay|vai|ruot|den|mau|bam|cong suat|dien ap|cu tra|xuat xu|trung quoc|nhat)\b|\d+\s*(?:w|v|kg|cm|mm|ml|l)\b/;
const SHORT_ACK_RE = /^(?:co|khong|dung|dung roi|chuan|phai|ok|oke)(?:\s+(?:em|a|nhe|nha|ban|shop))*$/;
const HANDOFF_RE = /\b(gap nhan vien|gap nguoi|tu van vien|chuyen vien|noi chuyen voi nguoi|hotline)\b/;
const isHsFollowUp = (normText, hsSession) => Boolean(hsSession?.hasOpenQuestion) && !NON_HS_TOPIC_RE.test(normText) && (SPEC_ANSWER_RE.test(normText) || SHORT_ACK_RE.test(normText));
const SAFE_FALLBACK = 'Dạ em ghi nhận yêu cầu rồi ạ, anh/chị nhắn thêm thông số hàng hoặc nhu cầu cụ thể để em hỗ trợ chuẩn nhất nhé.';

/** Gỡ tag {b}/{orange} cho WebChat và rút gọn khối NEEDS_FACTS quá dài thành <= 8 dòng dễ đọc. */
export function formatWebchatText(raw, { compactHs = true } = {}) {
  const clean = plain(balanceTags(String(raw ?? ''))).trim();
  const lines = clean.split('\n');
  if (!compactHs || lines.length <= 10 || /^🔎 Bản chi tiết/.test(clean) || !/Mã có thể \(chưa chốt/i.test(clean)) return clean;

  const head = lines.find((l) => l.startsWith('🔎 Phân loại:')) || lines[0];
  const codes = lines.filter((l) => /^\s*\d+\.\s+\d{4}\.\d{2}/.test(l)).slice(0, 2).map((l) => l.trim());
  const qIdx = lines.findIndex((l) => l.includes('❓ Cần bạn cho biết thêm'));
  const qs = qIdx >= 0 ? lines.slice(qIdx, qIdx + 4).filter((l) => l.trim() && !l.startsWith('👉')) : [];
  return [
    head,
    codes.length ? `Mã gợi ý tạm: ${codes.join(' | ')}` : '',
    ...qs,
    '💡 Nhắn ngắn gọn thông tin trên để em chốt mã, hoặc gõ "chi tiết" để xem đủ bảng thuế & văn bản.',
  ].filter(Boolean).join('\n');
}

function sanitizeMoney(reply, extraEvidence = []) {
  const text = cheSdt(redact(String(reply ?? ''))).trim();
  if (!text) return SAFE_FALLBACK;
  const known = evidenceNumbers([VERIFIED_OZ_EVIDENCE, extraEvidence]);
  const bad = extractMoney(text).filter((n) => !known.has(n));
  if (!bad.length) return text;
  const scrubbed = text.replace(/\d[\d.,]*\s*(?:đồng|vnđ|vnd|đ|tr|triệu|k)(?![\p{L}\p{N}])/giu, '[theo báo giá OZ]');
  return extractMoney(scrubbed).some((n) => !known.has(n)) ? SAFE_FALLBACK : scrubbed;
}

function buildMetaSummary(lastBotText) {
  const clean = plain(balanceTags(String(lastBotText || ''))).trim();
  if (!clean) return 'Dạ em xin lỗi vì trả lời hơi dài ạ! Anh/chị cần tra cứu mã HS, báo cước TQ→VN hay tìm nguồn 1688 cứ nhắn ngắn gọn một ý để em đáp ngay trong 2 dòng nhé.';
  const hs = /\b(\d{4}(?:\.\d{2}){1,2})\b/.exec(clean)?.[1];
  const q = /1\.\s*([^\n?]+\??)/.exec(clean)?.[1];
  if (hs && q) return `Dạ em xin lỗi vì tin trước hơi dài ạ!\nTóm tắt nhanh: mã tạm tính là ${hs} — anh/chị cho em biết: ${q}`;
  const firstLines = clean.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 2).join(' · ');
  return `Dạ em xin lỗi vì trả lời hơi dài ạ! Tóm tắt ngắn: ${firstLines.slice(0, 180)}`;
}

function offlineFallback(raw, normText, { recentMessages = [], hsSession = null } = {}) {
  const lastBot = [...recentMessages].reverse().find((m) => m.speaker === 'bot')?.text || '';
  if (META_STYLE_RE.test(normText)) return { intent: 'chat_le_tan', reply: buildMetaSummary(lastBot) };
  if (HANDOFF_RE.test(normText)) return { intent: 'handoff_staff', reply: `Dạ em chuyển chuyên viên OZ hỗ trợ trực tiếp anh/chị ngay ạ (hotline ${HOTLINE}).` };
  if (isHsFollowUp(normText, hsSession)) return { intent: 'hs_lookup' };
  if (BARE_HS_CODE_RE.test(raw.trim()) || EXPLICIT_HS_RE.test(normText)) return { intent: 'hs_lookup' };

  if (/\b(van phong|dia chi|o dau|may gio|lam viec)\b/.test(normText)) {
    return { intent: 'chat_le_tan', reply: 'Dạ văn phòng & kho OZ Việt Nam hỗ trợ tại Hà Nội và TP.HCM, làm việc 08:00–17:30 (T2–T7), còn Lễ tân web trực 24/7 ạ.\nAnh/chị đang dự định nhập mặt hàng gì để em tư vấn hướng đi nhanh nhất nhé?' };
  }
  if (/\b(moi tap|moi nhap|bat dau tu dau|buon hang trung quoc|chua biet|nen nhap)\b/.test(normText)) {
    return { intent: 'chat_le_tan', reply: 'Dạ mới bắt đầu nhập hàng TQ anh/chị đi theo 3 bước gọn: (1) Tìm xưởng chuẩn trên 1688/Taobao → (2) Ước lượng cước về VN theo kg/m3 → (3) Đi ủy thác chính ngạch nếu đơn lớn hoặc cần hóa đơn VAT.\nAnh/chị đang quan tâm mặt hàng nào để em gợi ý từ khóa tìm nguồn luôn nhé?' };
  }
  if (/\b(dat the|dat qua|cao the|mac qua|giam gia|bot khong|re hon)\b/.test(normText)) {
    return { intent: 'chat_le_tan', reply: 'Dạ cước TQ→VN bên em giảm dần theo bậc khối lượng (lô càng lớn hoặc đi đường biển/nguyên container đơn giá càng tối ưu ạ).\nAnh/chị cho em số kg/khối dự kiến và tuyến về HN hay TP.HCM để em tính phương án tiết kiệm nhất nhé!' };
  }
  if (/\b(tu khoa|tieng trung|tim giup|1688|taobao)\b/.test(normText)) {
    const kw = lookupChineseKeyword(raw);
    return { intent: 'chat_le_tan', reply: kw ? `Dạ từ khóa tiếng Trung chuẩn cho "${kw.vi}" là "${kw.zh}" ạ. Anh/chị dán vào 1688/Taobao để lọc xưởng Đầu trâu uy tín nhé!` : 'Dạ để tìm đúng xưởng gốc trên 1688/Taobao, anh/chị có thể bấm tìm bằng hình ảnh (📷) trên app hoặc gửi ảnh sản phẩm vào đây để em hỗ trợ gợi ý cách tìm xưởng ạ!' };
  }
  return { intent: 'chat_le_tan', reply: 'Dạ em là Lễ tân OZ Việt Nam ạ! Anh/chị nhắn rõ nhu cầu (báo cước TQ→VN, tìm xưởng 1688, ủy thác chính ngạch, khóa học 1-1 hay tra mã HS) để em đáp gọn đúng trọng tâm nhé.' };
}

const SYSTEM_PROMPT = `Bạn là bộ não Lễ tân thông minh của OZ Việt Nam (Vận chuyển TQ-VN, Tìm nguồn 1688/Taobao, Ủy thác XNK chính ngạch, Đào tạo XNK 1-1, Tra cứu Hải quan).
Trả về ĐÚNG MỘT JSON hợp lệ: {"intent":"chat_le_tan"|"hs_lookup"|"handoff_staff","reply":"..."}.
Luật định tuyến:
- "hs_lookup": CHỈ khi khách muốn phân loại mã HS một mặt hàng cụ thể, hỏi thuế/thủ tục nhập khẩu, kiểm tra SHTT, hoặc đang trả lời ĐÚNG thông số vật lý/chất liệu của câu hỏi HS còn mở.
- "handoff_staff": khách đòi gặp nhân viên thật hoặc báo hàng hỏng/mất/khiếu nại gấp.
- "chat_le_tan": MỌI câu còn lại (phàn nàn bot dài dòng, hỏi địa chỉ/giờ làm, mới tập nhập hàng TQ hỏi hướng đi, chê cước đắt, xin từ khóa tiếng Trung 1688, xã giao). Viết reply xưng "em", gọi "anh/chị", NGẮN GỌN tối đa 2–3 câu (<= 55 từ).
CẤM BỊA SỐ TIỀN hay MÃ HS ngoài dữ kiện trong Ngữ cảnh.`;

/** Tạo bộ não Lễ tân đa mặt trận (Gemini Flash + guardrail tốc độ cao + fallback offline). */
export function createReceptionistBrain({ apiKey = '', models = ['gemini-flash-latest', 'gemini-flash-lite-latest'], fetchImpl = fetch, timeoutMs = 8000, log = console } = {}) {
  async function askGemini(raw, recentMessages, hsSession, summary) {
    const historyText = recentMessages.slice(-6).map((m) => `${m.speaker === 'bot' ? 'Bot' : 'Khach'}: ${cheSdt(redact(String(m.text || ''))).slice(0, 220)}`).join('\n');
    const hsNote = hsSession?.hasOpenQuestion ? `Đang có câu hỏi HS chờ khách đáp (mã gợi ý: ${hsSession.lastHs || 'chưa chốt'}).` : 'Không có phiên tra HS nào đang mở.';
    const userPrompt = [summary ? `Tóm tắt khách: ${cheSdt(redact(summary))}` : '', hsNote, historyText ? `Lịch sử gần nhất:\n${historyText}` : '', `Tin mới của khách: "${cheSdt(redact(raw)).slice(0, 600)}"`].filter(Boolean).join('\n\n');
    const body = { systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] }, contents: [{ role: 'user', parts: [{ text: userPrompt }] }], generationConfig: { temperature: 0.2 } };
    for (const m of models) {
      try {
        const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
        });
        const j = await res.json().catch(() => null);
        if (!res.ok) continue;
        const rawTxt = (j?.candidates?.[0]?.content?.parts || []).map((p) => p.text).filter(Boolean).join('\n');
        const jsonMatch = /\{[\s\S]*\}/.exec(rawTxt);
        if (!jsonMatch) continue;
        const parsed = JSON.parse(jsonMatch[0]);
        if (!['chat_le_tan', 'hs_lookup', 'handoff_staff'].includes(parsed?.intent)) continue;
        const botEv = recentMessages.filter((x) => x.speaker === 'bot').map((x) => x.text);
        const replyText = parsed.reply ? sanitizeMoney(parsed.reply, botEv) : (parsed.intent === 'chat_le_tan' ? offlineFallback(raw, normVi(raw), { recentMessages, hsSession }).reply : undefined);
        return { intent: parsed.intent, reply: replyText };
      } catch (e) { log.warn?.('[reception-brain] gemini:', redact(e?.message)); }
    }
    return null;
  }

  async function decide({ text = '', hasPhoto = false, recentMessages = [], hsSession = null, summary = '' } = {}) {
    const raw = String(text ?? '').trim();
    const normText = normVi(raw);
    if (!raw && hasPhoto) return { intent: 'hs_lookup' };
    if (HS_CMD_RE.test(normText) || (hsSession?.lastHs && /^[0-7]$/.test(normText))) return { intent: 'hs_lookup' };
    if (BARE_HS_CODE_RE.test(raw) || EXPLICIT_HS_RE.test(normText) || (CODE_TAX_RE.test(raw) && TAX_WORD_RE.test(normText))) return { intent: 'hs_lookup' };
    if (META_STYLE_RE.test(normText)) return offlineFallback(raw, normText, { recentMessages, hsSession });

    const cskh = routeCskh({ text: raw, channel: 'web-chat', ...(hasPhoto ? { photoUrl: 'photo' } : {}) }, {});
    const isStrongCskh = cskh && (
      ['prohibited', 'nap-diem', 'chot-uy-thac', 'web-greeting', 'photo-guide', 'khoa-hoc', 'huong-dan', 'link-san', 'handoff', 'multi-1-4', 'rfq', 'tu-van'].includes(cskh.intent)
      || (cskh.intent === 'bao-cuoc' && (cskh.params?.weightKg != null || cskh.params?.volumeCbm != null || cskh.params?.isLargeOrSpecial))
      || Boolean(extractPhone(raw, new Set([HOTLINE])))
    );
    if (isStrongCskh) return { intent: 'cskh_rule' };
    if (isHsFollowUp(normText, hsSession)) return { intent: 'hs_lookup' };

    if (apiKey) {
      const llm = await askGemini(raw, recentMessages, hsSession, summary);
      if (llm) return llm;
    }
    return offlineFallback(raw, normText, { recentMessages, hsSession });
  }

  return { decide };
}
