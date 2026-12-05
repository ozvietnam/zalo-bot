# Kế hoạch Spec 026 (`026-on-dinh-tu-sua-doc-xnk04`)

- Phạm vi gọn trong 2 tệp lõi + 1 tệp test TDD + tài liệu:
  1. `core/quyen-agent-loop.js` (`< 270` dòng): thêm nhánh `doc:` trong `repairHint` yêu cầu `BỎ HẲN văn bản <số hiệu>`.
  2. `core/quyen-tool-policy.js` (`< 230` dòng): lọc chỉ dẫn nội bộ `(KHÔNG gọi tra_thue...)` khỏi dòng ghi chú hiển thị trong `buildSafeFallbackFromTraces` và nâng `clipClean(..., 420)`.
  3. `test/core/repair-doc-fallback-026.test.mjs`: TDD kiểm chứng `repairHint` nhánh `doc:` không đẩy `model` turn chưa kiểm và dự phòng `buildSafeFallbackFromTraces` đủ `VAT 8% (NĐ 174/2025/NĐ-CP) hoặc 10%.` sạch chỉ dẫn nội bộ.
  4. Đánh dấu xong `T2503` (`specs/025-siet-xnk04-va-trich-dan/tasks.md`) và cập nhật `docs/ROADMAP.md`, `docs/wiki/{tien-do,log}.md`.

## Constitution Check (`Điều I–IX`)
- **I. Một cửa gửi:** Giữ nguyên luồng qua `core/gate.js`.
- **II–III:** Không nới `verifyGroundedReply` (`doc:` vẫn bị chặn tuyệt đối) hay `moneyCheck`.
- **IV. Bằng chứng thắng lời khai:** Viết test TDD đỏ trước khi sửa code lõi; đo lại 4 cổng máy + Cổng thật `5/5` + kiểm sống `27/27`.
- **V. Tri thức một nhà:** Không nhúng số hiệu văn bản hay mã HS cố định vào code lõi.
- **VI. Đơn giản, 0 phụ thuộc:** `0` dependency mới, giữ `quyen-agent-loop.js < 270` dòng và `quyen-tool-policy.js < 230` dòng.
- **VII–IX:** Không rò bản nháp chưa kiểm, chỉ dẫn nội bộ `(KHÔNG gọi tra_thue...)`, hay bí mật.
