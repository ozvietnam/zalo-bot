# Tasks Spec 065

- [x] T065-1: Lập worktree `065-tri-nho-dai-han-2-nam-va-lien-mach-phien` & Spec/Plan/Tasks.
- [x] T065-2: Viết test đỏ `test/core/long-term-memory-065.test.mjs` (tái hiện vụ ấm tử sa > 2h, quay lại sau 745 ngày > 2 năm, đa kênh, đồng bộ `oz-khach-api`, chống rác & `widget.js` `403`, BVDLCN).
- [x] T065-3: Dựng `core/long-term-memory.js` (`0-dep`, `node:sqlite`, `240` dòng `< 260`) và vá `memory-summary.js`, `khach-api-adapter.js`, `neural-wiring.js` (`199` dòng), `ai-live-v2-helper.js` (`177` dòng), `webchat-security.js`, `widget.js`, `omnichannel/server.js`, `webchat-demo/server.js`, `quyen-soul.js`, `receptionist-brain.js`, `personal-bridge-gateway.js`, `channels-setup.js`.
- [x] T065-4: Cập nhật `docs/ROADMAP.md` & `docs/wiki/{du-lieu,nao-ai,an-toan,tien-do,log,trien-khai-van-hanh}.md` và chạy xanh toàn bộ cổng kiểm tra cục bộ (`npm test`, `npm run eval`, `kiem-wiki.mjs --nghiem`).
- [x] T065-5: Kiểm toán `oz-pr-auditor` ĐẠT, đẩy `PR #381` & gộp `main` (`1262d65`), gắn ổ đĩa bền `/app/data` cho Coolify `temwix7sfkrojnhccqvh9woh`, ghim `WEBCHAT_SECRET` + `SESSION_TTL_MS=86400000`, bảo toàn dữ liệu hiện tại, triển khai sống `chatbot` & `letan-web`, và đo nghiệm thu thực tế trên DB + `oz-khach-api` (`345 ms`, `0` `AbortError`).
