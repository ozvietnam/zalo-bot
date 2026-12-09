# Tasks 069: Checklist tích hợp Kit #63 & Kit #60

- [x] Viết `test/core/kit-63-60-069.test.mjs` Đỏ-trước (6 nhóm: `selectLiveToolBudget` & mở khóa `chatGraph`, `extractSpeculativeTargets` tiền nạp HS + văn bản quy phạm `<= 4500ms`, `createSafeSentenceStreamer` `holdbackChars` & giữ `"đã hết hiệu lực"`, `filterMicroConversationNoise` + `longTermMemory` giữ từ XNK ngắn & luồng `human`, `isWithinIanaQuietHours` đa múi giờ DST, trần dòng mọi tệp).
- [x] Cài đặt `core/live-lifecycle-kit.js` (`220` dòng) và nối vào `core/ai-live-v2-helper.js` (`181`), `core/ai-live-bridge.js` (`209`), `core/quyen-parallel-tools.js` (`97`), `core/quyen-agent-loop.js` (`246`), `core/quyen-tool-policy.js` (`229`), `core/long-term-memory.js` (`253`), `core/time.js` (`63`), `services/{omnichannel,webchat-demo}/server.js` (ưu tiên `MCP_PROTOCOL_2026`).
- [x] Đồng bộ số dòng `wc -l` vào `docs/wiki/an-toan.md`, cập nhật `docs/ROADMAP.md` & `docs/wiki/{tien-do,log,nao-ai}.md`.
- [x] Chạy xanh 4 cổng (`kit-63-60-069.test.mjs`, `npm test`, `npm run eval`, `node scripts/kiem-wiki.mjs --nghiem`) & qua `oz-pr-auditor`.
