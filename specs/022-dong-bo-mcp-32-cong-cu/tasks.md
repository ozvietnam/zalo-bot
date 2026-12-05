# Danh sách việc Spec 022 (`022-dong-bo-mcp-32-cong-cu`)

- [x] `T2201` Tạo spec, plan, tasks và test TDD đỏ `test/core/mcp-sync-022.test.mjs` + cập nhật `test/core/quyen-agent-loop.test.mjs` (`28 -> 32` công cụ).
- [x] `T2202` Cập nhật `core/quyen-tool-policy.js` (`MIEN_PHI` 16 công cụ, `LEGAL_STICKY`, `LEGAL_TOOL_RE`, giải `$ref` trong `sanitizeGeminiSchema`, đọc `items`/`entries`/`trangThaiHieuLuc`/`biThayTheBoi`/`tomTatNhap`/`dieuKhoanNguonA` trong `buildSafeFallbackFromTraces`).
- [x] `T2203` Cập nhật `packs/cskh/router.js` (`XNK-23` VND->RMB về `'legal'`) và `core/receptionist-brain.js` (truyền `effectiveHotline` vào prompt `askGemini`).
- [x] `T2204` Cập nhật wiki (`tien-do.md`, `kien-truc.md`, `nao-ai.md`, `log.md`, `ROADMAP.md`), chạy 4 cổng máy + `oz-pr-auditor`, mở PR, gộp `main`, triển khai `livesite-letan-web` và xác minh `5/5` + `18/18` HTTPS + kết nối MCP 32/32 công cụ trước khi báo `oz/oz-kiem-dinh`.
