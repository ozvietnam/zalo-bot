# Tasks — Spec 043 (`043-ord02-xuat-khau-da-khach`)

- [x] `T4301`: Tạo `core/cache-singleflight.js` (`AsyncLocalStorage` `tenantKey()` + `Singleflight` `LRU`, `PostgreSQL FORCE RLS` `0-dep`, IANA 2 bước `DST`, `verifyWebhookHmac` trên `Buffer` thô, `Causal Gate + BM25`).
- [x] `T4302`: Cập nhật `core/export-tenant-adapter.js` (`< 120` dòng) nối đồng hồ DST 2 bước + `Causal+BM25` & cập nhật `specs/001-nen-tang-chung/plan.md`.
- [x] `T4303`: Nâng cấp `core/mcp.js` hỗ trợ `MCP 2026-07-28` (`Stateless Core`, `mcp-method`/`mcp-name`, `ttlms`/`cachescope`, `Tasks`, `MRTR Elicitation` schema phẳng) và giữ tương thích ngược `'2025-06-18'`.
- [x] `T4304`: Rào `OWASP LLM01` (`![alt](url)`), trần `maxToolsPerTurn <= 6` & `maxToolRounds <= 3`, `tenantKey()` cache trong `core/quyen-tool-policy.js` & `core/quyen-agent-loop.js`.
- [x] `T4305`: Cập nhật `docs/tech-radar.json`, tài liệu/wiki (`docs/ROADMAP.md`, `docs/wiki/{kien-truc,an-toan,tien-do,log}.md`) + viết 2 bộ TDD `test/core/ord02-*-043.test.mjs` (`0` sửa test cũ), chạy kiểm tra, PR + CI + Deploy + báo cáo `measured` cho `oz/oz-tech-radar`.
