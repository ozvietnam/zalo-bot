# Tasks Spec 062

- [x] T6201: Viết kiểm thử TDD đỏ trước (`test/core/quyen-wit-parallel-062.test.mjs`)
- [x] T6202: Tạo `core/quyen-wit.js` (`QUYEN_WIT_BANK`, `detectAffectState`, `computeWitLevel`, `pickQuyenWit`, `buildWitPromptHint`, `buildReflexFrame`)
- [x] T6203: Tạo `core/quyen-parallel-tools.js` và nối chạy song song `Promise.all` + `speculativeFreeTools` vào `core/quyen-agent-loop.js` (giữ `<= 268` dòng)
- [x] T6204: Nối van hài hước & bộ nhớ `recentWitIds` vào `core/receptionist-brain.js` (`<= 258` dòng) và `services/webchat-demo/neural-wiring.js` (đúng `199` dòng)
- [x] T6205: Cập nhật `docs/ROADMAP.md` & `docs/wiki/{nao-ai,tien-do,an-toan,log}.md`, chạy `npm test`, `npm run eval`, `node scripts/kiem-wiki.mjs --nghiem` & kiểm toán `oz-pr-auditor`
