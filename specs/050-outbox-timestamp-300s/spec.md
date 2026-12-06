# Đặc tả 050 — Đồng bộ chữ ký Outbox Webhook `X-OZ-Timestamp` (`300s`)

## Bối cảnh
Kho `@oz/khach-api` (`PR #1 @ d1aeded`, đồng bộ với `erp-xnk PR #762`) ký webhook `XOA_DU_LIEU_BVDLCN` gửi sang `/api/webhooks/khach-outbox` kèm header `X-OZ-Timestamp` (epoch giây) theo công thức:
- `X-OZ-Chu-Ky: sha256=<HMAC-SHA256(secret, "${timestamp}.${rawBody}")>`
- Cửa sổ chống phát lại (replay window): `300` giây (`|nowSec - ts| <= 300`).

## Yêu cầu
1. Bảo toàn `0` dependency, Điều VI (`core/khach-api-adapter.js < 275` dòng, hiện `267` dòng) và Điều I (`services/webchat-demo/neural-wiring.js` giữ `199` dòng).
2. `createKhachOutboxWebhookHandler` xác minh chữ ký **fail-closed**: bắt buộc có đúng `1` header timestamp hợp lệ (`/^\d{1,13}$/`, trong cửa sổ `<= 300s`) và khớp `HMAC-SHA256(secret, "${ts}.${rawBody}")` qua `timingSafeEqual`; từ chối `401` mọi request thiếu timestamp (kể cả ký body-only), quá hạn `301s`, lệch tương lai `+301s`, tráo timestamp/khoảng trắng body hoặc gửi trùng header.
3. Giữ đồng bộ các số dòng & checkbox `Spec 049` (`core/sdt.js` `240` dòng, `[x] T4901`–`T4904`) trong tài liệu sau `PR #360` (`7fd2016`).
