# Kế hoạch Spec 025 (`025-siet-xnk04-va-trich-dan`)

- Sửa gọn 2 tệp lõi + 1 tệp test TDD:
  1. `core/quyen-agent-loop.js` (dưới trần `270` dòng): cập nhật `BASE_SYSTEM`, `repairHint(..., forbidTraThue)`, và chặn `tra_thue` theo tín hiệu dữ liệu `KHÔNG gọi tra_thue` trong `knowledgeNotes` đối với mã khách nêu không có trong Ghi chú tri thức.
  2. `core/receptionist-brain.js` (`< 300` dòng): cập nhật `SYSTEM_PROMPT` (`chat_le_tan` `≤ 85 từ`, giữ nguyên số hiệu NĐ/TT/NQ/Luật từ Ghi chú tri thức, không lặp mã sai khi từ chối).
  3. `test/core/kb-refusal-citations-025.test.mjs`: kiểm chứng chặn `tra_thue` cho mã khách nêu bị từ chối ở KB (`XNK-04`), vẫn cho phép `tra_thue` mã Chương 85, `repairHint` sạch không xúi gọi `tra_thue` và không còn echo mã sai.

## Constitution Check (`Điều I–IX`)
- **I. Một cửa gửi:** Không thay đổi luồng gửi; chỉ qua `core/gate.js`.
- **II–III:** Không nới `verifyGroundedReply` hay `moneyCheck`.
- **IV. Bằng chứng thắng lời khai:** Có test TDD offline trong `test/core/kb-refusal-citations-025.test.mjs`; đánh dấu `[x]` phần đã đo trên nhánh và `[ ] T2503` cho triển khai & đo sống sau gộp.
- **V. Tri thức một nhà:** Không nhúng bất kỳ mã HS/văn bản cố định nào vào điều kiện chặn trong `core/quyen-agent-loop.js` — đọc hoàn toàn từ chỉ dẫn `KHÔNG gọi tra_thue` và các mã có trong `knowledgeNotes`.
- **VI. Đơn giản, 0 phụ thuộc:** `0` dependency, `core/quyen-agent-loop.js` `< 270` dòng, `core/receptionist-brain.js` `< 300` dòng.
- **VII–IX:** Chặn vòng lặp vô ích, trung thực pháp lý, sạch bí mật và mã cấm lặp lại.
