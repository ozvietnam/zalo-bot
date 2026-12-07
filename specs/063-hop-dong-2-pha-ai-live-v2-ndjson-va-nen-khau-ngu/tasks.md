# Tasks Spec 063

- [x] T6301: Viết kiểm thử TDD đỏ trước (`test/core/ai-live-v2-ndjson-063.test.mjs`)
- [x] T6302: Tạo `core/ai-live-v2-helper.js` (`compressLiveSpeech`, `extractLiveScreenCard`, `sanitizeLiveBriefing`, `createNeuralAiLiveHandlers`)
- [x] T6303: Nâng cấp `core/ai-live-bridge.js` mở `POST /api/brain/ai-live-v2` (`NDJSON` 2 pha) giữ 100% tương thích `ai-live-v1` + công tắc `ZALO_BOT_AI_LIVE_V2`
- [x] T6304: Siết `stickyToolNames` cho `maxToolsPerTurn: 4` trong `core/quyen-agent-loop.js` & nối `services/webchat-demo/neural-wiring.js` (đúng `199` dòng)
- [x] T6305: Cập nhật `docs/ROADMAP.md` & `docs/wiki/{nao-ai,tien-do,an-toan,log}.md`, chạy `npm test`, `npm run eval`, `node scripts/kiem-wiki.mjs --nghiem` & kiểm toán `oz-pr-auditor`
