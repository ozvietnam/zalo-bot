# Danh Sách Việc Spec 014 (`T1401`–`T1405`)

- [x] **T1401:** Tạo `channels/multi-channel.js`, chuẩn hóa `deliver` trên `channels/{web-chat,zalo-oa,messenger,zalo-bot}.js`, tạo `core/omnichannel-webhooks.js` + `test/core/omnichannel-webhooks.test.mjs` (`13/13` xanh).
- [x] **T1402:** Tạo `core/personal-bridge-gateway.js`, `services/personal-bridge/server.js` + `test/core/personal-bridge-server.test.mjs` (`14/14` xanh).
- [x] **T1403:** Tạo `public/reception/index.html`, `public/reception/app.js` + `test/core/reception-console.test.mjs` (`10/10` xanh).
- [x] **T1404:** Tạo `services/omnichannel/{channels-setup.js,server.js}`, cập nhật `services/webchat-demo/{neural-wiring.js,server.js}` (`ZALO_BOT_NAO_KEY`, `/ban-le-tan`, `WEBCHAT_ALLOWED_ORIGINS`), thêm `test/core/omnichannel-e2e.test.mjs` (`6/6` xanh), cập nhật Spec 014 + `docs/ROADMAP.md` + `docs/tech-radar.json` + `docs/wiki/*`.
- [x] **T1405 (Pha Đèn Xanh/Vàng):** Triển khai Livesite `letan-web` kèm Docker named volume `/app/data` bền dữ liệu và kiểm thử endpoint sống; **4 Chốt Đèn Đỏ** bàn giao CEO/QT kích hoạt.
