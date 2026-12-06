# Plan 052: Vá tái kiểm V21 XNK (`ZALO-R21-01..03`)

## Lý do thêm mô-đun mới ngoài cấu trúc cũ (theo AGENTS.md)
- Tạo mới `core/brain-xnk-guard.js` (106 dòng, 0-dep) dùng chung cho `core/quyen-agent-loop.js` (đang chạm trần 269/269 dòng) và `core/receptionist-brain.js` (đang chạm trần 259/259 dòng), giữ nguyên toàn bộ giới hạn số dòng của các tệp lõi hiện có và tránh nhân đôi logic bổ sung trích dẫn XNK.

## Tệp thay đổi
- `core/brain-xnk-guard.js`: `boSungTrichDanXnk()` bổ sung tất định trích dẫn/từ khóa XNK còn thiếu từ thẻ tri thức đã khớp và xác thực lại bằng `verifyGroundedReply`.
- `packs/cskh/router.js`: mở rộng `{0,80}` → `{0,160}` cho `sac du phong` / `8507.60` / `pin nguy hiem` đi `20gp`/`40hc`/`cont` và bảo vệ `isPureFreight`.
- `core/oz-cortex-adapter.js`: ưu tiên thẻ `shtt-*` khi phát hiện `shtt-prohibited` (gồm câu hỏi `"túi Gucci giả lưu ý rủi ro gì"`, miễn chạm `"hàng gia dụng"`), dùng đúng biến `cap`.
- `core/quyen-agent-loop.js` & `core/receptionist-brain.js`: gắn `boSungTrichDanXnk` cho đường trả lời Gemini và xử lý `shtt-prohibited` trực tiếp trong `offlineFallback`.
- `core/webhook.js`: nối `createKhachOutboxWebhookHandler` (`/api/webhooks/khach-outbox`, giữ `<= 210` dòng `< 300`, giữ nguyên mọi mốc dòng `:40,:63,:70`) để `server.js` (`chatbot.uythacnhapkhau.com`) nhận lệnh xóa BVDLCN từ `oz-khach-api` đồng bộ với `services/webchat-demo`.
- `test/core/r21-xnk-shtt-052.test.mjs`: TDD đầy đủ cho `ZALO-R21-01..03`, `XNK-18` `REFUSAL_RE`, `POST /api/webhooks/khach-outbox` trên `core/webhook.js`, kiểm âm tính `"hàng gia dụng"` và trần dòng tệp lõi.
