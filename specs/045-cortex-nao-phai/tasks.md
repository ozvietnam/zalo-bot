# Tasks — Spec 045 (`045-cortex-nao-phai`)

- [x] `T4501`: Tạo `core/oz-cortex-adapter.js` (`143` dòng `< 175`) với bộ lọc 4 chốt `sanitizeCortexCard` + `createCortexKnowledgeHub` (ưu tiên `Não Trái`, khóa chính xác `Não Phải`, cách ly `allVerifiedNumbers()`).
- [x] `T4502`: Xuất bản sạch `core/knowledge/oz-cortex-sach.json` (`92` dòng `< 100`, đủ `86/86` thẻ từ `content-factory` `S-191`) qua cổng 4 chốt (`findLeak === null`, `extractMoney === []`).
- [x] `T4503`: Nối `createCortexKnowledgeHub` tại `services/webchat-demo/neural-wiring.js:2,40` (giữ nguyên đúng `199` dòng) cho `WebChat`, `Omnichannel` và `ai-live-v1`.
- [x] `T4504`: Viết TDD `test/core/cortex-nao-phai-045.test.mjs`, đăng ký `docs/tech-radar.json`, cập nhật `specs/044/tasks.md`, `docs/ROADMAP.md` và `docs/wiki/{an-toan,tien-do,log}.md`.
- [x] `T4505`: Chạy đủ `kiem-wiki.mjs --nghiem`, `npm test`, `npm run eval`, `qa-that --mock`, qua kiểm toán `oz-pr-auditor` & `CI` (`2536/2536` + `wiki`), gộp `PR #353` (`2544787`), triển khai `livesite-letan-web`, đo sống `22/22` V19 + `5/5` Cortex (`Ca 4–5` Cổng thật ĐẠT; `Ca 1–3` chạm trần `300` lượt/ngày `OZ_MCP_TOKEN`) và báo cáo `01a249bb` cho `oz/content-factory`.
