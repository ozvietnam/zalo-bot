# Plan 067: Sửa tối thiểu 3 tệp lõi + tài liệu

## Constitution Check
| Điều | Yêu cầu | Tuân thủ |
|---|---|---|
| Điều I | Chỉ `core/gate.js` gửi tin | Đạt (`0` thay đổi gửi tin) |
| Điều V | `0` dependency ngoài | Đạt (`package.json` giữ nguyên) |
| Điều VI | Mỗi tệp `< 300` dòng (hoặc đúng mốc wiki) | Đạt (`core/khach-api-adapter.js`: `267`, `core/quyen-wit.js`: `145`, `core/receptionist-brain.js`: `258`) |
| Điều VIII/IX | Không bịa số, che PII/bí mật, không lộ IP nội bộ | Đạt (bọc `ERP_VAL_RE` & khóa `witLevel=0` với nhãn hiệu/SHTT) |

## Tệp thay đổi
- `core/khach-api-adapter.js` (`267` dòng): cập nhật regex `ERP_VAL_RE` tại dòng `24`.
- `core/quyen-wit.js` (`145` dòng): cập nhật `wit-luong-xanh` (`:6`) và `RISK_TEXT_RE` (`:21`).
- `core/receptionist-brain.js` (`258` dòng): bổ sung `"thôi ạ"`, `"không cần nữa"`, `"tạm dừng"`, `"bỏ qua"`, `"hủy yêu cầu"` tại dòng `238` (bảo toàn `"thời trang"`, `"dạng thỏi"`, `"thỏi son"`).
- `test/core/qa-ca60-067.test.mjs`: kiểm chứng TDD Đỏ → Xanh cho cả 4 điểm + kiểm chống hồi quy dấu tiếng Việt.
- `docs/ROADMAP.md`, `docs/wiki/{tien-do,log,an-toan,nao-ai}.md`: cập nhật `PR #383` (`cb68eb0`) + `Spec 067`.
