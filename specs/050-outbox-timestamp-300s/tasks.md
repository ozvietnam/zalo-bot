# Tasks — Spec 050 (`050-outbox-timestamp-300s`)

- [x] `T5001`: Bổ sung `OUTBOX_REPLAY_WINDOW_GIAY = 300`, `taoChuKyOutbox(..., timestampSec)`, `xacMinhChuKyOutbox(..., timestampOrOpts)` và xác minh `X-OZ-Timestamp` `fail-closed` trong `core/khach-api-adapter.js:6,68,76,206` (`267` dòng `< 275`); viết TDD `test/core/outbox-timestamp-050.test.mjs` và cập nhật `test/core/khach-api-048.test.mjs`, `test/core/e2e-spec-048.test.mjs`.
- [x] `T5002`: Đồng bộ tài liệu `docs/ROADMAP.md`, `docs/wiki/{tien-do,log,an-toan}.md`, sửa sai lệch Spec `049` (`core/sdt.js` `240` dòng, `[x] T4901`–`T4904`) và lập `specs/050-outbox-timestamp-300s/{spec,plan,tasks}.md`; xác minh xanh `npm test`, `npm run eval`, `qa-that --mock`, `kiem-wiki.mjs --nghiem` & `radar-check.mjs`.
