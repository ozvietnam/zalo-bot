// packs/hs/muc-chot.js — đọc MỨC CHỐT của một kết quả phân loại theo hợp đồng một nguồn của hs-code-api
// (`docs/hop-dong/ket-qua-phan-loai.md`, mẫu `docs/hop-dong/mau/ket-qua-phan-loai.json`). Bot không tự
// chẩn đoán nghiệp vụ: Cổng (ozplugin#727) đã tính `daChot`/`trangThaiPhanLoai` thì dùng nguyên; chưa có
// thì đọc `status` backend theo đúng bảng của hợp đồng.
//
// Mã chắc (daChot) = status RESOLVED_BY_TABLE, không chạy thiếu AI (degraded), không lỗi engine/AI.
// REVIEW = mã đề xuất CHƯA chốt; NEEDS_EXPERT/NO_CANDIDATES = chưa xác định được; RETRY = gọi lại.

const THEO_STATUS = {
  RESOLVED_BY_TABLE: 'DA_CHOT',
  REVIEW: 'CAN_XAC_NHAN',
  NEED_FACTS: 'CAN_DU_KIEN',
  NEEDS_EXPERT: 'CAN_CHUYEN_GIA',
  NO_CANDIDATES: 'KHONG_RA_MA',
};

const laObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * `HS_NHAN_MUC_CHOT=1`: câu trả lời Zalo nói đúng mức chốt (không gắn ✅ cho mã chưa chốt, nói rõ
 * "chưa chốt"/"ứng viên", nói "gõ lại" khi engine quá giờ). Mặc định tắt = hành vi cũ.
 */
export function batNhanMucChot(env = process.env) {
  return /^(1|on|true)$/i.test(String(env?.HS_NHAN_MUC_CHOT ?? '').trim());
}

/**
 * @returns {{ muc: 'DA_CHOT'|'CAN_XAC_NHAN'|'CAN_DU_KIEN'|'CAN_CHUYEN_GIA'|'KHONG_RA_MA'|'THU_LAI'|'CHUA_RO', daChot: boolean }}
 */
export function docMucChot(r) {
  const top = laObj(r?.data) ? r.data : laObj(r) ? r : {};
  const kq = laObj(top.ketQua) ? top.ketQua : top;
  const na = laObj(kq.nextAction) ? kq.nextAction : {};
  const coMa = Array.isArray(kq.results) && kq.results.length > 0;
  if (!coMa && (na.type === 'RETRY' || top.trangThai === 'QUA_GIO' || kq.trangThai === 'QUA_GIO')) return { muc: 'THU_LAI', daChot: false };
  if (typeof top.daChot === 'boolean' && typeof top.trangThaiPhanLoai === 'string') {
    return { muc: top.daChot ? 'DA_CHOT' : top.trangThaiPhanLoai === 'DA_CHOT' ? 'CAN_XAC_NHAN' : top.trangThaiPhanLoai, daChot: top.daChot };
  }
  const theo = THEO_STATUS[String(kq.status || '')] || 'CHUA_RO';
  const thieuAi = kq.degraded === true || (laObj(kq.crossCheck) && kq.crossCheck.secondDegraded === true);
  const hong = !!kq.llmError || (laObj(kq.engine) && !!kq.engine.error);
  const daChot = theo === 'DA_CHOT' && !thieuAi && !hong;
  return { muc: theo === 'DA_CHOT' && !daChot ? 'CAN_XAC_NHAN' : theo, daChot };
}

/** Câu gọi lại khi engine chưa chạy xong (RETRY / QUA_GIO): không phải kết luận. */
export const CAU_THU_LAI = '⏳ Bộ phân loại chưa chạy xong lượt này (quá giờ). Anh/chị gõ lại sau ít phút giúp em, lượt này chưa có kết luận.';

/** Dòng nói rõ mức chốt cho mã CHƯA chốt (null khi đã chốt / cần dữ kiện). */
export function dongMucChot(muc) {
  if (muc === 'CAN_XAC_NHAN' || muc === 'CHUA_RO') return '{orange}Mã này CHƯA CHỐT: hệ thống chưa khép được theo bảng luật, anh/chị cần đối chiếu lại mô tả hàng trước khi khai.{/orange}';
  if (muc === 'CAN_CHUYEN_GIA' || muc === 'KHONG_RA_MA') return '{orange}Mã này mới là ỨNG VIÊN: hệ thống CHƯA xác định được mã, cần chuyên gia OZ xem lại trước khi khai.{/orange}';
  return null;
}
