# Tasks — Spec 048 (`048-khach-api-va-phan-luong-4-lan`)

- [x] `T4801`: Tạo `core/attribution-store.js` (`169` dòng `< 175`), vá rơi nguồn tại `channels/messenger.js` (`chuanHoaReferralMeta`, `postback`, `referral`), `core/engine.js:139` (`341` dòng), `core/debounce.js`, `core/webchat-gateway.js` và `public/webchat/widget.js`.
- [x] `T4802`: Tạo `core/khach-api-adapter.js` (`0-dep`, `/api/v1/khach/*`, `409 PHIEN_BAN_CU_HUMAN`, outbox `XOA_DU_LIEU_BVDLCN` chữ ký `X-OZ-Chu-Ky`) & thêm `eraseConv` tại `core/identity-stitch.js`.
- [x] `T4803`: Tạo `core/triage-router.js` (4 làn `< 5 ms`, `0 LLM` cho `SPAM_DO_GIA`, `AgentBriefingCard <= 800 token`, cấm hỏi lặp).
- [x] `T4804`: Nối dây `services/webchat-demo/neural-wiring.js`, `services/webchat-demo/server.js`, `services/omnichannel/server.js`, `core/omnichannel-webhooks.js`, `core/erp-reception.js` + viết TDD `test/core/*-048.test.mjs`, đồng bộ `docs/tech-radar.json`, `docs/ROADMAP.md` & `docs/wiki/*`.
- [ ] `T4805`: Chạy cổng kiểm (`kiem-wiki`, `npm test`, `npm run eval`, `qa-that --mock`), `oz-pr-auditor`, CI xanh, gộp PR, triển khai `livesite-letan-web`, đo sống & gửi báo cáo `measured` về `oz/oz-khach-api` + `oz/oz-tech-radar`.
