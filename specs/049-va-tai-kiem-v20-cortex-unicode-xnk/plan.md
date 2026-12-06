# Kế hoạch Triển khai Spec 049 (`049-va-tai-kiem-v20-cortex-unicode-xnk`)

## Constitution Check & Phân công worktree
- **Điều I (Một cửa gửi) & Điều IX (Bảo mật):** Không đụng `core/gate.js`; giữ nguyên `lib/` không tồn tại, không lộ bí mật/PII hay chuỗi cấm trong code/docs.
- **Điều VI (0 dependency, gọn tệp):** Không thêm dependency; bảo đảm `core/sdt.js < 260` (`<= 244`), `core/customers.js < 275`, `core/redact.js < 220` (`<= 199`).
- **Phân công Worker 3 (cô lập tệp trên `zalo-bot-wt-049`):**
  1. `core/sdt.js` (`242` dòng) & `core/customers.js` (`264` dòng): mở rộng `LOP_DAU`/`WS_INV` & khử `\u0000`/ký tự vô hình trong `extractPhone`.
  2. `core/redact.js` (`195` dòng): đóng `5` biến thể biên (`x/Users/oz`, `Bearer\n/\\n`, `Bearer [...]`, `Authorization: CustomScheme`, `URL_TLDS` mới), giữ hiệu năng ReDoS `< 150 ms` trên chuỗi `25KB+`.
  3. `test/core/r20-sdt-redact-049.test.mjs`: viết bộ kiểm thử TDD chứng minh bất biến `cheSdt ⊇ extractPhone`, `findLeak(redact(s)) === null`, idempotency và hiệu năng `< 150 ms`.
  4. `ZALO-R20-DOCS`: đồng bộ `docs/wiki/tien-do.md`, `docs/wiki/log.md`, `docs/tech-radar.json` (giữ `updatedAt: "2026-12-03"`), `docs/ROADMAP.md` và `specs/049-va-tai-kiem-v20-cortex-unicode-xnk/*`.
- **Cổng kiểm chứng:**
  - `wc -l core/{sdt,customers,redact}.js`
  - `node --disable-warning=ExperimentalWarning --test test/core/r20-sdt-redact-049.test.mjs test/core/security-redact-v20-046.test.mjs test/core/security-redact-v19-044.test.mjs test/core/export-tenant-adapter.test.mjs`
  - `node scripts/kiem-wiki.mjs --nghiem`
  - `node ~/.gemini/config/plugins/oz-brain/scripts/radar-check.mjs docs/tech-radar.json`
