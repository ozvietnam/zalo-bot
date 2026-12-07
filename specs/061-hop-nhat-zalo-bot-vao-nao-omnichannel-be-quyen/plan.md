# Plan Spec 061

1. `Dockerfile` (`15` dòng): trỏ `CMD` sang `services/omnichannel/server.js`.
2. `packs/hs/llm2.js` (`62` dòng): bóc `<think>...</think>` khỏi nội dung `LLM2`.
3. `core/receptionist-brain.js` (`257` dòng `<= 258`): đặt rõ vai trò `"Bạn là Bé Quyên — bộ não Lễ tân thông minh của OZ Việt Nam"` tại `SYSTEM_PROMPT`.
4. `core/webhook.js` (`< 240` dòng): chấp nhận cả `/webhook/zalo` và `/webhook/zalo-bot`, nhận `beforeEngine` (bỏ qua tin nhóm không nhắc tên) & `onTurnDone`.
5. `packs/hs/index.js` (`< 135` dòng, giữ `moneyCheck: false` tại dòng `26`): khóa & áp dụng `xungHoKhach` cho mọi phản hồi và kết quả job nền HS.
6. `services/omnichannel/server.js` (`<= 295` dòng): kế thừa `bot.db`, `getMe()`, `recover()`, nối `beforeEngine: observeInbound` + `onTurnDone: neural.onTurnDone` cho `zaloWebhook`, hỗ trợ `ZALO_MODE=polling` khi chạy CLI.
7. Đồng bộ `docs/ROADMAP.md` & `docs/wiki/{an-toan,trien-khai-van-hanh,tien-do,log}.md`, chạy đủ 3 cổng + kiểm toán chéo `oz-pr-auditor`.
