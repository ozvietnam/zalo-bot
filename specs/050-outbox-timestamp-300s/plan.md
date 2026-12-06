# Kế hoạch Triển khai Spec 050 (`050-outbox-timestamp-300s`)

1. **`core/khach-api-adapter.js` (`267` dòng `< 275`):**
   - Xuất `OUTBOX_REPLAY_WINDOW_GIAY = 300`.
   - Mở rộng `taoChuKyOutbox(payloadJson, secret, timestampSec)` ghép `${ts}.${rawBody}` khi có `timestampSec`.
   - Mở rộng `xacMinhChuKyOutbox` nhận cả chữ ký tham số vị trí kiểu `oz-khach-api/src/outbox.ts` và options object `{ timestampSec, maxAgeGiay, nowMs, requireTimestamp }`.
   - Cập nhật `createKhachOutboxWebhookHandler` buộc `requireTimestamp: true` & từ chối header trùng lặp (`Array.isArray(...)`) -> `401 invalid-signature`.
2. **Kiểm thử TDD:**
   - Thêm `test/core/outbox-timestamp-050.test.mjs` kiểm chứng khớp chuẩn `oz-khach-api`, mọi ca biên `±300s` / `±301s` / thiếu / sai định dạng / tráo body / trùng header.
   - Cập nhật `test/core/khach-api-048.test.mjs` và `test/core/e2e-spec-048.test.mjs` gửi kèm `X-OZ-Timestamp`.
3. **Đồng bộ tài liệu & cổng:**
   - Đồng bộ `docs/ROADMAP.md`, `docs/wiki/{tien-do,log,an-toan}.md`, `specs/049-va-tai-kiem-v20-cortex-unicode-xnk/{plan,tasks}.md` và `specs/050-outbox-timestamp-300s/*`.
   - Chạy xanh `npm test`, `npm run eval`, `node scripts/qa-that.mjs --mock`, `node scripts/kiem-wiki.mjs --nghiem`, `radar-check.mjs` và kiểm toán độc lập `oz-pr-auditor`.
