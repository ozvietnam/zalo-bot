# Tasks 067: Checklist triển khai & kiểm chứng

- [x] Viết bộ test Đỏ `test/core/qa-ca60-067.test.mjs` cho `[ZALO-066-P2-01]`, `[ZALO-066-P2-02]`, `[ZALO-066-P3-01/02]` và xác nhận fail.
- [x] Vá `core/khach-api-adapter.js:24`, `core/quyen-wit.js:6,21`, `core/receptionist-brain.js:238` (giữ nguyên trần dòng `267`/`145`/`258`).
- [x] Đồng bộ `docs/ROADMAP.md` & `docs/wiki/{tien-do,log,nao-ai}.md` (`PR #383` `cb68eb0` + `Spec 067`).
- [x] Chạy kiểm chứng cục bộ đầy đủ (`qa-ca60-067.test.mjs`, `npm test`, `npm run eval`, `node scripts/kiem-wiki.mjs --nghiem`) & kiểm toán `oz-pr-auditor`.
