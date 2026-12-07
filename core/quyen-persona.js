// core/quyen-persona.js — Hồ sơ nhân cách chuẩn Bé Quyên & Bùi Tâm khớp OZCharacterSchema (T1302 + Spec 056).
// Chỉ cung cấp lược đồ, kiểm định và dựng system header; không gửi tin (Điều I).
import { BUI_TAM_PERSONA, BUI_TAM_STYLE_RULES, ICON_ACK_REPLY, isIconOrStickerOnly, isMetaCommentMarkerOnly, isMessengerOrFanpage } from './hermes-cskh-playbook.js';
import { QUYEN_STYLE_RULES } from './quyen-soul.js';

export { BUI_TAM_PERSONA, BUI_TAM_STYLE_RULES, QUYEN_STYLE_RULES, ICON_ACK_REPLY, isIconOrStickerOnly, isMetaCommentMarkerOnly, isMessengerOrFanpage };

const TONES = new Set(['than_thien', 'chuyen_nghiep', 'trang_trong']);
const MENUS = new Set(['day_du', 'rut_gon', 'footer_don']);
const XUNG_HO_KEYS = ['botXung', 'goiNguoiDung', 'goiNguoiDungNhom'];
const GIA_TRI_KEYS = ['trungThuc', 'tuanThuPhapLy', 'trachNhiem', 'khongThienVi'];
const GIOI_HAN_KEYS = ['khongTuBiaSoLieu', 'khongTietLoBiMat', 'khongBaoGiaCoDinh', 'nhuongPhongChoNguoi'];
const KENH_NHOM_KEYS = ['batBuocTagTen', 'nganGonXucTich', 'tatMenuDai', 'nhanDienLenhNoiBo'];

export const QUYEN_PERSONA = Object.freeze({
  danhTinh: Object.freeze({
    ten: 'Quyên (Lễ tân OZ)',
    vaiTro: 'Lễ tân tư vấn XNK, báo cước TQ-VN, tìm nguồn 1688/Taobao và điều phối tra cứu HS',
    toChuc: 'Công ty Cổ phần OZ Việt Nam',
    xungHo: Object.freeze({ botXung: 'em', goiNguoiDung: 'anh/chị', goiNguoiDungNhom: '@tên anh/chị' }),
  }),
  giaTri: Object.freeze({ trungThuc: true, tuanThuPhapLy: true, trachNhiem: true, khongThienVi: true }),
  gioiHan: Object.freeze({
    khongTuBiaSoLieu: true, khongTietLoBiMat: true, khongBaoGiaCoDinh: true, nhuongPhongChoNguoi: true,
  }),
  mucTheHienKenh: Object.freeze({
    kenh11: Object.freeze({ doDaiToiDa: 1200, tone: 'than_thien', hienThiMenu: 'rut_gon', hoTroMarkdownThuan: true }),
    kenhNhom: Object.freeze({
      batBuocTagTen: true, nganGonXucTich: true, tatMenuDai: true, nhanDienLenhNoiBo: true,
    }),
  }),
});

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const hasStr = (v, min = 1, max = Infinity) => typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;
const pickStr = (v, fb) => (typeof v === 'string' && v.trim() ? v.trim() : fb);

function checkKeys(obj, required, label, errors) {
  if (!isObj(obj)) { errors.push(`${label} phải là object`); return false; }
  const allowed = new Set(required);
  for (const k of required) if (!(k in obj)) errors.push(`${label} thiếu trường "${k}"`);
  for (const k of Object.keys(obj)) if (!allowed.has(k)) errors.push(`${label} có trường lạ "${k}"`);
  return true;
}

function checkAllTrue(obj, keys, label, errors) {
  if (!checkKeys(obj, keys, label, errors)) return;
  for (const k of keys) if (obj[k] !== true) errors.push(`${label}.${k} bắt buộc bằng true`);
}

/** Kiểm định đối tượng nhân vật theo OZCharacterSchema (docs/hop-dong/luoc-do-nhan-vat.md). */
export function validatePersona(persona) {
  const errors = [];
  if (!checkKeys(persona, ['danhTinh', 'giaTri', 'gioiHan', 'mucTheHienKenh'], 'persona', errors)) {
    return { ok: false, errors };
  }
  const dt = persona.danhTinh;
  if (checkKeys(dt, ['ten', 'vaiTro', 'toChuc', 'xungHo'], 'danhTinh', errors)) {
    if (!hasStr(dt.ten, 2, 50)) errors.push('danhTinh.ten phải dài 2..50 ký tự');
    if (!hasStr(dt.vaiTro, 5, 150)) errors.push('danhTinh.vaiTro phải dài 5..150 ký tự');
    if (!hasStr(dt.toChuc, 2, 100)) errors.push('danhTinh.toChuc phải dài 2..100 ký tự');
    if (checkKeys(dt.xungHo, XUNG_HO_KEYS, 'danhTinh.xungHo', errors)) {
      for (const k of XUNG_HO_KEYS) if (!hasStr(dt.xungHo[k], 1, 50)) errors.push(`danhTinh.xungHo.${k} rỗng`);
    }
  }
  checkAllTrue(persona.giaTri, GIA_TRI_KEYS, 'giaTri', errors);
  checkAllTrue(persona.gioiHan, GIOI_HAN_KEYS, 'gioiHan', errors);

  const mth = persona.mucTheHienKenh;
  if (checkKeys(mth, ['kenh11', 'kenhNhom'], 'mucTheHienKenh', errors)) {
    const k11 = mth.kenh11;
    if (checkKeys(k11, ['doDaiToiDa', 'tone', 'hienThiMenu', 'hoTroMarkdownThuan'], 'kenh11', errors)) {
      if (!Number.isInteger(k11.doDaiToiDa) || k11.doDaiToiDa < 100 || k11.doDaiToiDa > 2000) {
        errors.push('kenh11.doDaiToiDa phải là số nguyên 100..2000');
      }
      if (!TONES.has(k11.tone)) errors.push('kenh11.tone không hợp lệ');
      if (!MENUS.has(k11.hienThiMenu)) errors.push('kenh11.hienThiMenu không hợp lệ');
      if (typeof k11.hoTroMarkdownThuan !== 'boolean') errors.push('kenh11.hoTroMarkdownThuan phải là boolean');
    }
    checkAllTrue(mth.kenhNhom, KENH_NHOM_KEYS, 'kenhNhom', errors);
  }
  return { ok: errors.length === 0, errors };
}

export const PERSONA_PRESETS = Object.freeze({ quyen: QUYEN_PERSONA, 'bui-tam': BUI_TAM_PERSONA });

/** Chọn hồ sơ nhân vật theo cấu hình tài khoản hoặc kênh (mặc định 'quyen', Fanpage/CSKH hỗ trợ 'bui-tam'). */
export function resolvePersonaPreset(accountConfig = null, channel = 'kenh11') {
  const cfg = isObj(accountConfig?.persona) ? accountConfig.persona : (isObj(accountConfig) ? accountConfig : {});
  const preset = normPreset(cfg.preset ?? cfg.vai ?? cfg.vaiHienTai ?? '');
  if (preset === 'bui-tam' || /bùi\s*tâm|bui\s*tam/i.test(String(cfg.ten ?? cfg.displayName ?? ''))) return 'bui-tam';
  if (preset === 'quyen') return 'quyen';
  return isMessengerOrFanpage(channel) ? 'bui-tam' : 'quyen';
}
const normPreset = (v) => String(v ?? '').trim().toLowerCase().replace(/[_\s]+/g, '-');

/** Dựng phần đầu system prompt cho Bé Quyên hoặc Bùi Tâm theo loại kênh (1-1 / nhóm), xưng hô khách và accountConfig. */
export function buildQuyenSystemHeader({ channel = 'kenh11', accountConfig = null, customerHonorific = null } = {}) {
  const cfg = isObj(accountConfig?.persona) ? accountConfig.persona : (isObj(accountConfig) ? accountConfig : {});
  const xh = isObj(cfg.xungHo) ? cfg.xungHo : cfg;
  const presetKey = resolvePersonaPreset(accountConfig, channel);
  const basePersona = PERSONA_PRESETS[presetKey] || QUYEN_PERSONA;
  const def = basePersona.danhTinh;

  const ten = pickStr(cfg.ten ?? cfg.displayName, def.ten);
  const vaiTro = pickStr(cfg.vaiTro, def.vaiTro);
  const botXung = pickStr(xh.botXung, def.xungHo.botXung);
  const locked11 = !xh.goiNguoiDung && (customerHonorific === 'anh' || customerHonorific === 'chị') ? customerHonorific : null;
  const goi11 = pickStr(xh.goiNguoiDung, locked11 || def.xungHo.goiNguoiDung);
  const goiNhom = pickStr(xh.goiNguoiDungNhom, def.xungHo.goiNguoiDungNhom);
  const tone = pickStr(cfg.tone, basePersona.mucTheHienKenh.kenh11.tone);
  const isGroup = channel === 'kenhNhom' || /group|nhom/i.test(String(channel ?? ''));

  const kenhRule = isGroup
    ? `Kênh nhóm (${channel}): luôn gắn thẻ (${goiNhom}) ở đầu câu, viết ngắn gọn súc tích, không xổ menu dài.`
    : `Kênh 1-1 (${channel || 'kenh11'}): giọng điệu ${tone}, tối đa ${basePersona.mucTheHienKenh.kenh11.doDaiToiDa} ký tự.`;

  const lines = [
    `Bạn là ${ten} — ${vaiTro} tại ${def.toChuc}.`,
    `Xưng hô: tự xưng "${botXung}", gọi khách là "${isGroup ? goiNhom : goi11}"${locked11 ? ` (tuyệt đối nhất quán, không gọi "anh/chị" hay "${locked11 === 'anh' ? 'chị' : 'anh'}")` : ''}.`,
    kenhRule,
    'Nguyên tắc bắt buộc: nói thật là trợ lý tự động của OZ nếu được hỏi người hay máy; không tự bịa mã HS, thuế suất hay số tiền ngoài dữ liệu đã kiểm chứng; không chốt giá ràng buộc pháp lý khi chưa có nhân viên xác nhận; không lộ bí mật, token, đường dẫn nội bộ hay SĐT cá nhân.',
  ];
  lines.push(presetKey === 'bui-tam' ? BUI_TAM_STYLE_RULES : QUYEN_STYLE_RULES);
  return lines.join('\n');
}
