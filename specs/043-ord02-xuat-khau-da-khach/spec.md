# Đặc tả 043 — Kiến trúc Xuất khẩu Đa Khách Thuê `0-dep` (`ORD-2026-12-05-02`)

## Bối cảnh
Thực thi lệnh nâng cấp kiến trúc **`ORD-2026-12-05-02`** từ `oz/oz-tech-radar` (báo cáo nghiên cứu sâu `oz-deep-research/reports/2026-12-05-ord-02-dynamic-tool-routing-mcp-2026-va-live-voice-node22.md`) cho kho `zalo-bot`, giữ **0 dependency runtime** trên Node.js `>= 22.13` và tương thích ngược `100%` với toàn bộ đường chạy hiện hữu (`SQLite` đơn nút + Cổng OZ `MCP 2025-06-18`).

## Yêu cầu chức năng & An toàn
1. **`AsyncLocalStorage` `tenantKey()` + `Singleflight` `LRU` + Hợp đồng PostgreSQL `FORCE RLS` (`0-dep`):**
   - Khóa cache duy nhất `tenantKey()` đọc `tenantId` từ `AsyncLocalStorage`, fail-closed khi thiếu hoặc lệch khách thuê; hai khách thuê chạy đồng thời `< 1 ms` không dùng chung bộ đệm.
   - Bộ sinh SQL & giao dịch RLS `0-dep` nhận `{ query }`: `NOSUPERUSER NOBYPASSRLS`, `ENABLE/FORCE ROW LEVEL SECURITY`, `NULLIF(current_setting('app.tenant_id', true), '')::uuid`, `security_invoker = true`, `BEGIN` -> `SELECT set_config('app.tenant_id', $1, true)` -> `COMMIT`/`ROLLBACK`.
2. **Múi giờ `IANA` 2 bước chống lệch `DST`:**
   - Định dạng `Intl.DateTimeFormat` kèm `formatToParts()` + giải ngược 2 bước UTC cho ngày chuyển mùa `23h`/`25h` (`America/Los_Angeles`, `Europe/Berlin`) và múi giờ lẻ (`+05:30`, `+05:45`), khoảng Giờ Yên `[startMin, endMin)`, tuyệt đối không cộng cứng `86_400_000 ms`.
3. **Webhook `Buffer` thô + `OWASP LLM01`:**
   - `verifyWebhookHmac`: kiểm `Buffer.isBuffer(rawBody)`, cửa sổ `timestamp`, độ dài `Buffer` trước `crypto.timingSafeEqual`, hỗ trợ xoay vòng 2 khóa và trả `401` khi thiếu/sai chữ ký.
   - Rào `OWASP LLM01`: khử ẩn ảnh Markdown `![alt](url)`, giữ nguyên `thoughtSignature`, khóa `maxToolRounds <= 3` & `maxToolsPerTurn <= 6` bằng mã Node.js ngoài LLM.
4. **Định tuyến `Causal Gate + BM25` (`<= 6` công cụ `< 1 ms`) & `MCP 2026-07-28`:**
   - Giữ mặc định `'2025-06-18'` và bổ sung đầy đủ `'2026-07-28'` (`mcp-method`/`mcp-name`, `_meta.io.modelcontextprotocol/*`, `ttlms`/`cachescope`, `Tasks` `tasks/get`/`tasks/update`/`subscriptions/listen`, `MRTR` `Elicitation` schema phẳng cấm trường nhạy cảm, và lùi an toàn về `'2025-06-18'`).
