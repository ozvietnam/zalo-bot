# Spec 061: Hợp nhất Kênh Bot Zalo vào Bộ Não Đa Kênh `omnichannel` của Bé Quyên

## Bối cảnh
- Máy chủ web (`letan-web.uythacnhapkhau.com`) đã chạy trọn bộ não Bé Quyên (`Spec 060`), còn đầu kênh Bot Zalo công khai (`chatbot.uythacnhapkhau.com`) vẫn khởi chạy từ `Dockerfile` → `server.js` (chỉ có 7 gói HS kiểu cũ, chưa có `observeInbound`/bộ não Bé Quyên, chưa khóa `xungHoKhach`, chưa hiện lên `/ban-le-tan`).

## Yêu cầu chức năng & an toàn
1. Chuyển entrypoint mặc định trong `Dockerfile` sang `services/omnichannel/server.js`, giữ nguyên `server.js` (`<= 125` dòng) và giữ nguyên `apk add --no-cache ffmpeg`.
2. `services/omnichannel/server.js` kế thừa `bot.db` nếu đã tồn tại trên `/app/data` (khi chưa có `omnichannel.db`), tự nạp tên bot từ `channel.getMe()` vào `botNames`, chạy `gate.recover()` / `engine.jobs.recover()` / `engine.recover()`, nhận đủ cả `/webhook/zalo` lẫn `/webhook/zalo-bot`, nối `beforeEngine` + `onTurnDone` vào `createWebhookHandler`, và hỗ trợ `ZALO_MODE=polling` khi chạy trực tiếp.
3. `packs/hs/index.js` khóa & áp dụng `xungHoKhach` lên cả câu hỏi/bổ sung HS (giữ `moneyCheck: false` tại dòng 26 và không đánh mất `text_styles` Zalo); `packs/hs/llm2.js` loại bỏ thẻ `<think>...</think>`; `core/receptionist-brain.js` nêu rõ `"Bạn là Bé Quyên"` trong `SYSTEM_PROMPT`.
4. Giữ nguyên Hiến chương: chỉ `core/gate.js` gọi `.sendText`/`.sendVoice`, 0 thư viện npm ngoài, 0 lộ SĐT/IP/bí mật/từ cấm, trần dòng tệp chuẩn.
