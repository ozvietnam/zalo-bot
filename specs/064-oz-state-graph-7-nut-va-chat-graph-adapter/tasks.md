# Tasks Spec 064

- [x] T6401: Viết kiểm thử TDD đỏ trước (`test/core/oz-state-graph-064.test.mjs`)
- [x] T6402: Tạo `core/oz-state-graph.js` (7 nút `N1..N7`, `MAX_CLARIFY_TURNS = 2`, quạt song song `Promise.all` `N5`, kiểm chứng `N6`, Checkpoint bền `N7`)
- [x] T6403: Tạo `core/chat-graph-adapter.js` (chặn cứng `Mastra`) và gắn tùy chọn `OZ_CHAT_GRAPH_ENABLED` trong `core/ai-live-v2-helper.js`
- [x] T6404: Cập nhật `docs/tech-radar.json` + chạy `radar-check.mjs`
- [x] T6405: Cập nhật `docs/ROADMAP.md` & `docs/wiki/{nao-ai,tien-do,an-toan,log}.md`, chạy `npm test`, `npm run eval`, `node scripts/kiem-wiki.mjs --nghiem` & kiểm toán `oz-pr-auditor`
