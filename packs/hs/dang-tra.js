// packs/hs/dang-tra.js — câu "đang tra" giọng Quyên (issue #168, phần 1).
//
// Lõi (`core/bao-dang-tra.js`) quyết định LÚC NÀO gửi (lượt phải đợi Cổng quá 1,5 giây, hoặc có việc
// nền); gói chỉ soạn CHỮ. Câu ngắn, xưng em, gọi anh/chị, không emoji, không hứa con số nào ngoài
// "khoảng 1 phút" (Cổng phân loại ~45 giây sau khi chuyển Gemini 3.5 Flash — bình luận 10/11 12:26).

import { resolveConversationHonorific, applyHonorific } from '../../core/quyen-soul.js';
/** Công cụ Cổng thuộc việc phân loại mã (chậm nhất, thường 20–60 giây). */
const PHAN_LOAI = new Set(['phan_loai_hs', 'bo_sung_du_kien', 'ket_qua_phan_loai']);

export const CAU_DANG_TRA = Object.freeze({
  phanLoai: 'Dạ em đang tra mã cho anh/chị, khoảng 1 phút ạ, chờ em chút nhé.',
  viecNen: 'Dạ em đang kiểm cho anh/chị, khoảng 1 phút ạ, chờ em chút nhé.',
  anh: 'Dạ em đang xem ảnh và tra cho anh/chị, chờ em chút nhé ạ.',
  chung: 'Dạ để em tra cho anh/chị ạ, chờ em chút nhé.',
  // Việc nền quá 60 giây chưa xong: báo tiến độ MỘT lần (issue #168, mục 3) — chữ khác hẳn câu đầu.
  tienDo: 'Dạ Cổng vẫn đang phân tích kỹ mặt hàng này, anh/chị đợi em thêm ít phút, xong em gửi ngay ạ.',
  // Cổng treo quá hạn chờ trong lượt (OZV-496 lỗi 2): câu tạm đúng giọng — không im, không bịa mã.
  congCham: 'Dạ Cổng đang bận, em xin ít phút rồi tra lại giúp anh/chị ạ.',
});

/**
 * @param {object} turn
 * @param {object|null} ctx
 * @param {{ congCu?: string|null, viecNen?: boolean, tienDo?: boolean, congCham?: boolean }} info
 * @returns {string|null}
 */
export function cauDangTra(turn, ctx, { congCu = null, viecNen = false, tienDo = false, congCham = false } = {}) {
  const msg = tienDo ? CAU_DANG_TRA.tienDo
    : congCham ? CAU_DANG_TRA.congCham
    : congCu === 'anh' ? CAU_DANG_TRA.anh
    : PHAN_LOAI.has(congCu) ? CAU_DANG_TRA.phanLoai
    : viecNen ? CAU_DANG_TRA.viecNen
    : CAU_DANG_TRA.chung;
  const xh = resolveConversationHonorific({ rawText: turn?.text || '', sessionHonorific: ctx?.session?.get?.()?.xungHoKhach });
  return applyHonorific(msg, xh);
}
