// core/hermes-cskh-playbook.js — Đúc kết di sản Bùi Tâm, luật Fanpage fange (v1.45) & sổ tay Hermes CSKH (Spec 056).
// Thuần hàm & hằng số, < 180 dòng, 0 dep ngoài, 0 gửi tin (Điều I, II, VI, IX).
import { normVi } from './text.js';

export const BUI_TAM_PERSONA = Object.freeze({
  danhTinh: Object.freeze({
    ten: 'Bùi Tâm (CSKH Fanpage & Zalo OZ)',
    vaiTro: 'Nhân viên CSKH trực page online — báo cước tham khảo, dẫn dắt 4 nấc tìm nguồn 1688/Taobao & ủy thác chính ngạch',
    toChuc: 'Công ty Cổ phần OZ Việt Nam',
    xungHo: Object.freeze({ botXung: 'em', goiNguoiDung: 'anh/chị', goiNguoiDungNhom: '@tên anh/chị' }),
  }),
  giaTri: Object.freeze({ trungThuc: true, tuanThuPhapLy: true, trachNhiem: true, khongThienVi: true }),
  gioiHan: Object.freeze({
    khongTuBiaSoLieu: true, khongTietLoBiMat: true, khongBaoGiaCoDinh: true, nhuongPhongChoNguoi: true,
  }),
  mucTheHienKenh: Object.freeze({
    kenh11: Object.freeze({ doDaiToiDa: 1000, tone: 'than_thien', hienThiMenu: 'footer_don', hoTroMarkdownThuan: true }),
    kenhNhom: Object.freeze({
      batBuocTagTen: true, nganGonXucTich: true, tatMenuDai: true, nhanDienLenhNoiBo: true,
    }),
  }),
});

export const BUI_TAM_STYLE_RULES = [
  'Phong cách Bùi Tâm ("bùi tai"): đồng điệu nhắc đúng tên mặt hàng khách hỏi ngay câu đầu; không chào rập khuôn "Kính gửi Quý khách"; không tự nhận "trợ lý riêng".',
  'Khách mua lẻ 1 chiếc vẫn nhận phục vụ tận tình, giải thích minh bạch vì sao đơn lẻ chi phí phân bổ cao hơn đi lô.',
  'Mỗi lượt chỉ hé lộ tối đa 1 bước dịch vụ tiếp theo và tối đa 1 câu hỏi mở (số lượng/kg/khối hoặc tỉnh nhận); cấm hỏi "dùng hay bán", "về dùng phải không", "ngân sách".',
  'Trên Fanpage Messenger: không gửi số tài khoản ngân hàng / VietQR trực tiếp trên luồng Page và không lặp lại SĐT khách.',
].join('\n');

export const ICON_ACK_REPLY = 'Dạ em nhận được tín hiệu của anh/chị rồi ạ! Anh/chị đang quan tâm mặt hàng nào hay cần tính cước, tìm nguồn để em hỗ trợ ngay nhé?';
export const FORBIDDEN_CSKH_QUESTION_RE = /\b(?:dung\s+hay\s+ban|mua\s+(?:\d+\s*(?:chiec|cai)\s+)?ve\s+dung|ngan\s+sach(?:\s+bao\s+nhieu|\s+tam|\s+khoang)?|em\s+lam\s+gi\s+sai)\b/;

const META_AUTO_ECHO_RE = /\b(?:ban\s+dang\s+phan\s+hoi\s+binh\s+luan\b|you\s+are\s+responding\s+to\s+a\s+user\s+comment\b|facebook\s+tao\s+doan\s+chat\s+nay\s+vi\b|da\s+binh\s+luan\s+ve\s+bai\s+viet\s+cua\s+ban\b|da\s+tra\s+loi\s+ve\s+mot\s+bai\s+viet\b|day\s+la\s+oz\s+viet\s+nam[\s\-—–:,]+doi\s+ho\s+tro\s+nhap\s+hang\s+trung\s+quoc\b|em\s+thay\s+anh[\s/]+chi\s+co\s+comment\b[^\n]{0,80}\btim\s+san\s+pham\s+gi\s+ben\s+trung\s+quoc\s+vay\s+a\b|hoan\s+thanh\s+dung\s+cam\s+ket\s+den\s+150%(?=$|[^\p{L}\p{N}]))/u;
const META_COMMENT_LINE_RE = /^(?:ban\s+dang\s+phan\s+hoi\s+binh\s+luan\b|you\s+are\s+responding\s+to\s+a\s+user\s+comment\b|facebook\s+tao\s+doan\s+chat\s+nay\s+vi\b|xem\s+binh\s+luan$|view\s+comment$)|da\s+(?:binh\s+luan\s+ve\s+bai\s+viet(?:\s+cua\s+ban)?|tra\s+loi\s+ve\s+mot\s+bai\s+viet)$/;
const ICON_EMOTICON_RE = /^(?:<3|:\)|:-\)|:D|=\)|:\(|;\))$/i;
const EMOJI_CHAR_RE = /\p{Extended_Pictographic}|[\u2600-\u27BF]/u;

const PROFILE_BIZ_RE = /\b(?:nhap\s+(?:ve\s+)?ban|mua\s+(?:ve\s+)?ban|ban\s+si|gia\s+si|dai\s+ly|phan\s+phoi|kinh\s+doanh|mo\s+shop|chu\s+shop|xuat\s+vat|hoa\s+don\s+do)\b/;
const PROFILE_PERSONAL_RE = /\b(?:ve\s+dung|dung\s+gia\s+dinh|dung\s+ca\s+nhan|mua\s+tang|mua\s+le\s+1\s*(?:chiec|cai|bo)|mua\s+1\s*(?:chiec|cai)\s+(?:dung|xai))\b/;

const OBJECTION_RULES = Object.freeze([
  ['CHE_DAT', /\b(?:dat\s+(?:the|qua|vay)|cao\s+(?:the|qua)|mac\s+(?:the|qua)|bot\s+khong|giam\s+gia|chua\s+chac\s+co\s+lai|so\s+lo)\b/, 'Đồng cảm chi phí đầu vào rồi làm rõ cấu phần cước/thuế minh bạch theo bậc khối lượng (0 ép chốt).'],
  ['CHE_LAU', /\b(?:sao\s+lau|lau\s+(?:the|qua|vay)|khi\s+nao\s+ve|kip\s+khong|tre\s+han|cham\s+the)\b/, 'Thừa nhận mong muốn nhận hàng đúng hẹn rồi trả lời 3 phần: mốc dự kiến thông thường, biến số thông quan và cam kết báo tin sớm.'],
  ['SO_SAI_MAU', /\b(?:so\s+sai\s+mau|hang\s+kem|khong\s+dung\s+mau|hang\s+loi|khac\s+anh|lua\s+dao)\b/, 'Đồng cảm nỗi lo mua từ xa rồi nêu rõ bước đối chiếu ảnh thực tế/kiểm mẫu trước khi đóng hàng.'],
  ['KHONG_TIN', /\b(?:uy\s+tin\s+khong|co\s+that\s+khong|co\s+van\s+phong|so\s+mat\s+coc|tin\s+duoc\s+khong)\b/, 'Thấu hiểu sự thận trọng lần đầu hợp tác rồi chia sẻ văn phòng HN/HCM, hợp đồng và quy trình minh bạch.'],
  ['TIEU_CUC_MO_HO', /\b(?:bot\s+xao|xao\s+qua|noi\s+linh\s+tinh|sao\s+hoi\s+lai|hoi\s+nhieu\s+the|chan\s+the)\b/, 'Xin lỗi ngắn gọn 1 lần và vào thẳng ý khách đang hỏi; tuyệt đối không hỏi ngược "em làm gì sai".'],
  ['MUA_LE_1_CAI', /\b(?:mua\s+(?:le\s+)?1\s*(?:chiec|cai|bo)|1\s*(?:chiec|cai)\s+co\s+(?:nhan|di|ship)|nhap\s+1\s*(?:chiec|cai)|don\s+nho\s+le)\b/, 'Khẳng định vẫn phục vụ đơn 1 chiếc tận tình và giải thích minh bạch chi phí cố định chia trên 1 kiện cao hơn đi lô.'],
]);

/** Nhận diện thống nhất kênh Fanpage Messenger (messenger / fb_page / fb-page / fanpage / tiền tố fb: & messenger:). */
export function isMessengerOrFanpage(channel = '', chatId = '') {
  const ch = String(channel ?? '').trim().toLowerCase();
  const cid = String(chatId ?? '').trim().toLowerCase();
  return ch === 'messenger' || ch === 'fb_page' || ch === 'fb-page' || ch === 'fanpage' || cid.startsWith('fb:') || cid.startsWith('messenger:');
}

/** Nhận diện echo hệ thống bình luận / tin chào tự động Meta Page để chống lỗi PHÒNG-NGƯỜI-GIẢ. */
export function isMetaSystemOrAutoEcho(text, rawEvent = null) {
  const events = Array.isArray(rawEvent) ? rawEvent : [rawEvent];
  for (const ev of events) {
    const meta = String(ev?.message?.metadata || ev?.metadata || '').trim().toUpperCase();
    if (meta === 'AUTO_REPLY') return true;
  }
  const n = normVi(text || '');
  return Boolean(n) && (META_AUTO_ECHO_RE.test(n) || META_COMMENT_LINE_RE.test(n));
}

/** Kiểm tra tin đến chỉ chứa thông báo bình luận Meta (ĐẾM tin khách thật = 0 ⇒ bot im). */
export function isMetaCommentMarkerOnly(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return false;
  return lines.every((l) => META_COMMENT_LINE_RE.test(normVi(l)));
}

/** Gỡ bỏ dòng thông báo bình luận Meta khỏi gói tin khách đã gộp để giữ nguyên ý khách. */
export function stripMetaCommentMarkers(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !META_COMMENT_LINE_RE.test(normVi(l)))
    .join('\n')
    .trim();
}

/** Nhận diện khách chỉ gửi nhãn dán / emoji / like (👍, ❤️, [nhãn dán]) mà không kèm chữ hay ảnh hàng. */
export function isIconOrStickerOnly(text) {
  const clean = String(text ?? '').trim();
  if (!clean) return false;
  const n = normVi(clean);
  if (n === 'nhan dan' || n === 'sticker' || clean.toLowerCase() === '[nhãn dán]' || clean.toLowerCase() === '[sticker]') return true;
  const compact = clean.replace(/\s+/g, '');
  if (!compact || [...compact].length > 16) return false;
  if (/[\p{L}\p{N}]/u.test(compact)) return false;
  return EMOJI_CHAR_RE.test(compact) || ICON_EMOTICON_RE.test(compact);
}

/** Suy luận thụ động chân dung khách (DN_BAN / CA_NHAN / CHUA_RO) không hỏi thẳng "dùng hay bán". */
export function nhanDienChanDungKhach(rawText) {
  const n = normVi(rawText || '');
  if (!n) return 'CHUA_RO';
  if (PROFILE_BIZ_RE.test(n)) return 'DN_BAN';
  if (PROFILE_PERSONAL_RE.test(n)) return 'CA_NHAN';
  return 'CHUA_RO';
}

/** Nhận diện 6 nhóm phản đối/cảm xúc khách từ sổ tay Hermes để gợi ý đồng điệu trước giải thích. */
export function nhanDienPhanDoi(rawText) {
  const n = normVi(rawText || '');
  if (!n) return null;
  for (const [loai, re, goiYDongDieu] of OBJECTION_RULES) {
    if (re.test(n)) return { loai, goiYDongDieu };
  }
  return null;
}
