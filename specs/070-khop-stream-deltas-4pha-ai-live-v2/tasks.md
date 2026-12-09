# Tasks 070: Checklist khớp 4 pha `streamDeltas: true`

- [x] Viết TDD Đỏ `test/core/ai-live-4pha-070.test.mjs` (4 pha khi `streamDeltas: true`, giữ `displayOnly` + `speechText` chuẩn hóa, `turnId` `luot-[a-z]{10}`, 2 pha mặc định khi bỏ trống `streamDeltas`, trần dòng).
- [x] Cập nhật `core/ai-live-bridge.js` (`212` dòng) & `core/ai-live-v2-helper.js` (`190` dòng) giữ đúng trần dòng.
- [x] Cập nhật `docs/wiki/an-toan.md` khớp `wc -l`, `docs/ROADMAP.md`, `docs/wiki/{tien-do,log,nao-ai}.md`.
- [x] Chạy xanh 4 cổng (`ai-live-4pha-070.test.mjs`, `npm test`, `npm run eval`, `node scripts/kiem-wiki.mjs --nghiem`) & qua `oz-pr-auditor`.
