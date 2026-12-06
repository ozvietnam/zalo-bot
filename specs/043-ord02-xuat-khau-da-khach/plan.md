# Kế hoạch Triển khai 043 (`043-ord02-xuat-khau-da-khach`)

## Quyết định cấu trúc tệp & Lý do tệp mới
- **Tạo mới `core/cache-singleflight.js` (`< 260` dòng):** Gom các khối thuần `0-dep` của `ORD-2026-12-05-02` gồm `AsyncLocalStorage` `tenantKey()` + `createTenantSingleflight`, bộ dựng SQL/giao dịch PostgreSQL `FORCE RLS` (`buildTenantRlsMigrationSql`, `withTenantTransaction`), đồng hồ IANA 2 bước `DST` (`getLocalParts`, `zonedWallTimeToUtcMs`, `nextLocalBoundaryUtc`, `isQuietMinuteWindow`), `verifyWebhookHmac` trên `Buffer` thô và `rankToolsCausalBm25`.
  - **Lý do tạo tệp ngoài cấu trúc ban đầu:** (1) `test/core/export-tenant-adapter.test.mjs:234` khóa cứng `core/export-tenant-adapter.js < 120` dòng; (2) giữ mọi tệp lõi `< 300` dòng (Điều VI Hiến pháp) với `0` thư viện ngoài. Đã cập nhật đồng bộ tại `specs/001-nen-tang-chung/plan.md`.
- **Cập nhật tối giản các tệp lõi hiện hữu (`0` đổi hành vi mặc định `OFF == main`):**
  - `core/export-tenant-adapter.js` (`< 120` dòng): nối sang `core/cache-singleflight.js`, thêm `localDateKey`, `nextLocalMidnightUtc`, `nextQuietEndUtc`, phút yên `[startMin, endMin)` và `Causal Gate + BM25`.
  - `core/mcp.js` (`< 280` dòng): giữ mặc định `'2025-06-18'`, hỗ trợ trọn `'2026-07-28'` Stateless Core + `Tasks` + `MRTR Elicitation` rào schema phẳng (`validateElicitationSchema`).
  - `core/quyen-tool-policy.js` (`<= 229` dòng) & `core/quyen-agent-loop.js` (`<= 268` dòng): mặc định `<= 6` công cụ/lượt, trần cứng `maxToolRounds <= 3`, khử `![alt](url)`, khóa cache `tenantKey()`, giữ `thoughtSignature`.
- **Cập nhật radar & bộ test mới (`0` sửa tệp test cũ):**
  - `docs/tech-radar.json`: bổ sung 2 mục `ord02-mcp-2026-07-28-routing` & `ord02-multitenant-rls-iana-guard` (giữ nguyên mốc `2026-12-03 -> 2026-12-17` của mục cũ để `export-tenant-adapter.test.mjs` xanh).
  - Thêm `test/core/ord02-tenant-rls-iana-043.test.mjs` và `test/core/ord02-mcp-routing-guard-043.test.mjs`.
