# Danh sách việc Spec 025 (`025-siet-xnk04-va-trich-dan`)

- [x] `T2501` Chặn `tra_thue` trên mã khách nêu không có trong KB khi `knowledgeNotes` có chỉ dẫn `KHÔNG gọi tra_thue`, sửa `BASE_SYSTEM` & `repairHint` (`core/quyen-agent-loop.js`) và mở rộng trích dẫn văn bản cho `chat_le_tan` (`core/receptionist-brain.js`).
- [x] `T2502` Viết TDD `test/core/kb-refusal-citations-025.test.mjs`, hoàn tất mục `T2404` ở `specs/024` (đã đo `5/5` trên `37ceb52`), cập nhật `wiki` + `ROADMAP.md`, chạy 4 cổng máy (`EXIT=0`).
- [x] `T2503` Kiểm toán `oz-pr-auditor` (`ĐẠT` `5ecb5c21`), mở PR xanh CI (`PR #331`, `ee89649`), triển khai `livesite-letan-web`, đo sống `XNK-10/13/14/22/23`, `typo_may_rua_mat 3/3`, `5/5` `nghiem-thu-cong-that.mjs` (phần tự sửa `doc:` và fallback `XNK-04` chuyển tiếp xử lý triệt để ở Spec 026).
