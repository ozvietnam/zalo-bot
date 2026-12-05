# Danh sách việc Spec 026 (`026-on-dinh-tu-sua-doc-xnk04`)

- [x] `T2601` Viết test TDD đỏ (`test/core/repair-doc-fallback-026.test.mjs`), sửa `core/quyen-agent-loop.js` (`repairHint` nhánh `doc:` `268` dòng `< 270`) và `core/quyen-tool-policy.js` (lọc chỉ dẫn nội bộ & nới `clipClean` ghi chú lên `420`, `221` dòng `< 230`).
- [x] `T2602` Đánh dấu `T2503 [x]`, cập nhật `docs/ROADMAP.md` & `docs/wiki/{tien-do,log}.md`, chạy 4 cổng máy (`npm test`, `npm run eval`, `qa-that --mock`, `kiem-wiki.mjs --nghiem` với `EXIT=0`).
- [x] `T2603` Kiểm toán `oz-pr-auditor` (`ĐẠT` `8d94e12b`), mở `PR #332` xanh CI, gộp `main` (`06c772b`), triển khai `livesite-letan-web:06c772b`, đo `5/5` Cổng thật + `26/27` sống (`XNK-04` đủ nội dung, bổ sung cụm từ `"không được"` ở Spec 027) và báo `oz/oz-kiem-dinh`.
