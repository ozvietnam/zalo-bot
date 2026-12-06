# Đặc tả 049 — Vá tái kiểm V20 (`ZALO-R20-01..04` & `ZALO-R20-DOCS`)

## Bối cảnh
Đóng các khiếm khuyết biên còn lại từ báo cáo tái kiểm V20 (`049-va-tai-kiem-v20-cortex-unicode-xnk`, áp dụng trên nền `main @ 0e43750` sau Spec 048), giữ nguyên:
- `0` thư viện ngoài (`package.json` giữ 0 dependency);
- Đạt trần dòng nghiêm ngặt từng tệp lõi (`core/sdt.js < 260`, `core/customers.js < 275`, `core/redact.js < 220` và giữ nguyên ngưỡng test hồi quy `sdt.js <= 244`, `redact.js <= 199`);
- Giữ vững bất biến `cheSdt ⊇ extractPhone` và `findLeak(redact(s)) === null`, không làm hỏng URL hợp lệ, UUID hay mã HS `8413.70.90`.

## Phạm vi các nhóm việc
1. **`T4901`–`T4902` (Luồng song song 1–2):** Vá các điểm Cortex, Unicode/grounding và XNK/brain-loop theo phân công riêng của các worktree song song.
2. **`T4903` — `ZALO-R20-04` (`core/sdt.js`, `core/customers.js`, `core/redact.js`, `test/core/r20-sdt-redact-049.test.mjs`):**
   - `core/sdt.js`: mở rộng `LOP_DAU` và bộ quét khoảng trắng `WS_INV` bao gồm `\u0000-\u001F\u007F\u00AD\u034F\u061C\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF` để `spansTrong` / `CHAY` / mở rộng `+` và `(` xuyên qua ký tự điều khiển/vô hình, giữ nguyên luật tách mã HS `8413.70.90`.
   - `core/customers.js`: trong `extractPhone`, khử nhóm ký tự điều khiển/vô hình sau `.normalize('NFKC')` để nhận đúng SĐT khách có chèn `\u0000` hay ký tự vô hình mà vẫn bảo toàn bất biến `cheSdt ⊇ extractPhone`.
   - `core/redact.js`:
     - Vá đường dẫn hệ thống có ký tự dính ngay trước `/Users|/home|/opt|/var|/etc|/root` (như `x/Users/oz` → `x***`) trong `PATH`, `INTERNAL_PATH_RE` và `URL_TAIL_PATH_RE`, giữ nguyên `isSafeOzPath` cho URL OZ hợp lệ.
     - Hỗ trợ `(?:\s|\\+[nrt])+` giữa `Bearer` / scheme xác thực và token (`Bearer\nsecret123456`, `Bearer\\nsecret123456`).
     - Hỗ trợ token dạng `[...]` trong `TOKEN_BODY` (`Bearer [abc123456]`) mà không phá `Bearer ***`, `Bearer ***[1]`, `[EMAIL]` hay `[STACK]`.
     - Mở rộng `AUTH_HEADER_RE` cho custom scheme `[A-Za-z][A-Za-z0-9_.-]{1,23}` (như `Authorization: CustomScheme <secret>`).
     - Bổ sung nhóm TLD thông dụng (`us|tv|sh|gg|ly|to|pro|tech|cloud|store|link|click|live|icu|pw|ws|asia|mobi|name|tel|int`) vào `URL_TLDS` để bắt PII trong `evil.us/u079099012345`.
3. **`T4904` — `ZALO-R20-DOCS` (`docs/wiki/tien-do.md`, `docs/wiki/log.md`, `docs/tech-radar.json`, `docs/ROADMAP.md`, `specs/049-va-tai-kiem-v20-cortex-unicode-xnk/*`):**
   - Cập nhật `docs/wiki/tien-do.md` mốc `0e43750` (Spec 048), đánh dấu `[x] T4805`, bổ sung Spec `049` (`T4901`–`T4904`).
   - Cập nhật `docs/tech-radar.json` giữ nguyên `"updatedAt": "2026-12-03"` ở dòng 4 và cập nhật mô tả tri thức dòng 45 (`23 thẻ tri thức cơ sở + 134 thẻ OZ Cortex (133 hoạt động)`).
   - Bổ sung mục Spec 049 lên đầu `docs/wiki/log.md` và cập nhật `docs/ROADMAP.md`.
