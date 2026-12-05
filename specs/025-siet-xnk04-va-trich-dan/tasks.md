# Danh sách việc Spec 025 (`025-siet-xnk04-va-trich-dan`)

- [x] `T2501` Chặn `tra_thue` trên mã khách nêu không có trong KB khi `knowledgeNotes` có chỉ dẫn `KHÔNG gọi tra_thue`, sửa `BASE_SYSTEM` & `repairHint` (`core/quyen-agent-loop.js`) và mở rộng trích dẫn văn bản cho `chat_le_tan` (`core/receptionist-brain.js`).
- [x] `T2502` Viết TDD `test/core/kb-refusal-citations-025.test.mjs`, hoàn tất mục `T2404` ở `specs/024` (đã đo `5/5` trên `37ceb52`), cập nhật `wiki` + `ROADMAP.md`, chạy 4 cổng máy (`EXIT=0`).
- [ ] `T2503` Kiểm toán `oz-pr-auditor` (`ĐẠT`), mở PR xanh CI, gộp `main`, triển khai `livesite-letan-web`, đo sống `XNK-04/10/14/22/23`, `5/5` `nghiem-thu-cong-that.mjs` và báo `oz/oz-kiem-dinh`.
