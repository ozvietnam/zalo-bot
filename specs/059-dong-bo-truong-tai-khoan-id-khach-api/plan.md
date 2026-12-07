# Kế hoạch Spec 059: Đồng bộ `taiKhoanId` với `@oz/khach-api`

## Phạm vi thay đổi
1. `core/khach-api-adapter.js:174,177` (giữ `<= 267` dòng): đổi tham số & thân gửi trong `xacThucDinhDanh` sang `taiKhoanId: taiKhoanId ?? taiKhoanCongId`, không gửi `taiKhoanCongId`.
2. `test/core/khach-api-048.test.mjs`: viết TDD đỏ trước kiểm chứng `taiKhoanId`, ánh xạ tương thích ngược `taiKhoanCongId -> taiKhoanId` và ưu tiên `taiKhoanId ?? taiKhoanCongId`, xác nhận `'taiKhoanCongId' in body === false`.
3. Cập nhật `docs/ROADMAP.md` (đánh dấu `058` xong `PR #373 2207ae6` & thêm `059`) cùng `docs/wiki/{tien-do,an-toan,log}.md`.

## Constitution Check
| Điều | Quy tắc | Trạng thái |
|---|---|---|
| I | Chỉ `core/gate.js` gửi tin | Đạt (`0` thay đổi gửi tin) |
| VI | `0` dep ngoài, `core/khach-api-adapter.js < 275` dòng | Đạt (`267` dòng) |
| IX | Không lộ PII/secret, tuân thủ hợp đồng `@oz/khach-api` | Đạt |
