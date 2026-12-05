import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderError, renderResult, renderClassify } from '../render.js';

// Câu dịch vụ sẵn có cho nhóm lỗi tài khoản OZ (render.js) — dùng lại nguyên văn.
const CAU_TAI_KHOAN = 'Công cụ này cần tài khoản OZ — liên hệ quản trị bot để cấu hình.';
// Thông báo thật của Cổng OZ khi tài khoản chưa đồng ý điều khoản thử nghiệm — có nội dung nội bộ.
const TB_NOI_BO = 'Tài khoản chưa đồng ý điều khoản thử nghiệm (phiên bản m2-2026-10) của Cổng OZ. Liên hệ đầu mối OZ để hoàn tất.';
const R_CHUA_DONG_Y = { ok: false, loi: 'CHUA_DONG_Y', thongBao: TB_NOI_BO, dongY: null, diemDaHoan: false };

test('renderError: lỗi CHUA_DONG_Y chỉ trả câu dịch vụ tài khoản, không lộ điều khoản thử nghiệm/đầu mối OZ', () => {
  const out = renderError(R_CHUA_DONG_Y);
  assert.match(out, /Công cụ này cần tài khoản OZ — liên hệ quản trị bot để cấu hình\./);
  assert.doesNotMatch(out, /điều khoản thử nghiệm/i);
  assert.doesNotMatch(out, /đầu mối OZ/i);
  assert.doesNotMatch(out, /m2-2026-10/);
  assert.equal(out, `⚠️ ${CAU_TAI_KHOAN}`);
});

test('renderError: lỗi CHUA_DONG_Y không bị gộp vào nhóm hết điểm', () => {
  const out = renderError(R_CHUA_DONG_Y);
  assert.doesNotMatch(out, /hết điểm/i);
});

test('renderError: CHUA_DONG_Y có thongBaoKhach của gói thì hiện câu gói + câu dịch vụ tài khoản, vẫn không lộ thông báo gốc', () => {
  const out = renderError({ ...R_CHUA_DONG_Y, thongBaoKhach: 'Chưa có kết quả cho mã này.' });
  assert.match(out, /Chưa có kết quả cho mã này\./);
  assert.match(out, /Công cụ này cần tài khoản OZ — liên hệ quản trị bot để cấu hình\./);
  assert.doesNotMatch(out, /điều khoản thử nghiệm/i);
});

test('hồi quy: lỗi chưa đăng nhập vẫn hiện câu dịch vụ tài khoản như cũ', () => {
  const out = renderError({ ok: false, loi: 'DANG_NHAP', thongBao: 'Chưa đăng nhập' });
  assert.equal(out, `⚠️ Chưa đăng nhập\n${CAU_TAI_KHOAN}`);
});

test('hồi quy: lỗi hết điểm vẫn hiện câu hết điểm như cũ', () => {
  const out = renderError({ ok: false, loi: 'HET_DIEM', thongBao: 'Hết điểm' });
  assert.equal(out, '⚠️ Hết điểm\nTài khoản OZ của bot đã hết điểm cho công cụ này.');
});

test('renderResult/renderClassify: kết quả lỗi CHUA_DONG_Y đi qua renderError, không lộ thông báo nội bộ', () => {
  const rr = renderResult(R_CHUA_DONG_Y);
  assert.match(rr, /Công cụ này cần tài khoản OZ/);
  assert.doesNotMatch(rr, /điều khoản thử nghiệm/i);
  const rc = renderClassify(R_CHUA_DONG_Y);
  assert.match(rc, /Công cụ này cần tài khoản OZ/);
  assert.doesNotMatch(rc, /điều khoản thử nghiệm/i);
});

test('renderResult: kết quả mang loi=CHUA_DONG_Y (kể cả ok=true) vẫn không lộ thông báo nội bộ', () => {
  const rr = renderResult({ ok: true, loi: 'CHUA_DONG_Y', thongBao: TB_NOI_BO });
  assert.match(rr, /Công cụ này cần tài khoản OZ/);
  assert.doesNotMatch(rr, /điều khoản thử nghiệm/i);
});
