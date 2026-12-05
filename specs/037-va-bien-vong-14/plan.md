# Kế hoạch kỹ thuật Spec 037 (`037-va-bien-vong-14`)

1. **`ZALO-R13-01` (`core/knowledge-hub.js`, `core/quyen-tool-policy.js`, `core/receptionist-brain.js`):**
   - Bổ sung `normHub(s)` tại `core/knowledge-hub.js` và đồng bộ `normKb` / `qTokens` cho `"thuế 8%"`, `"C/O mẫu E"`, `"C/O form E"`, `"37/2026"`, `"cho den"`, `"đóng gỗ"`, `"kiểm tra"`, `"đổi tệ"`, `"tệ hôm nay"`.
   - Khôi phục `"Báo giá tệ hôm nay"` (`rmb_te`) mà vẫn bảo vệ `"Báo giá tệ hôm nay vậy shop"` / `"đánh giá tệ quá"` = rỗng; chặn `thanh-toan-chinh-ngach-vnd-usd` trong `isOffTopicNote` khi `"Thanh toán tự do qua ngân hàng"`.
2. **`ZALO-R13-02` (`core/quyen-tool-policy.js`, `packs/hs/render.js`, `packs/hs/giong-quyen.js`):**
   - `stripTags` / `stripAngleAndCtrl` vá `</script/>`, `\"`, nháy lẻ trong `<script ...>` và `<script>UNCLOSED`.
   - `packs/hs/render.js` nối `hasInternalTerms` + `stripAngleAndCtrl` trong `isSafeText` / `cleanSafe`, lọc `businessText`, `renderResult` (`chiPhi.diem`), `nhanXuatXu`, `renderPhanLoaiDayDu` (`maHs`, `maCua`), và `packs/hs/giong-quyen.js` (`maHs`).
3. **`ZALO-R13-03` (`core/receptionist-brain.js`, `core/quyen-agent-loop.js`):**
   - Thu hẹp `OFFICE_ASK_RE` (tránh cướp `"văn phòng phẩm"`, `"nhân viên văn phòng"`, `"ghế ... văn phòng"`, `"đóng/mở cửa"`, `"xin ở đâu"`); mở rộng `PURE_SPEC_BLOCK_RE` + dùng `!EXPLICIT_FREIGHT_RE` tại `isSpecPolicy`.
   - Mở rộng `collectArgHs` / `buildHsForbidder` đóng đủ `12` bypass mới (`–`, `;`, `HS9019`, `ch090`, `ma_hs`, `heading`, `nested`, mảng 1 số / `['90',['19','10']]`, `'901'`, `'090191010'`).
4. **`ZALO-R13-04` (`core/redact.js`, `core/receptionist-brain.js`, `core/sdt.js`):**
   - Vá bất biến `findLeak(redact(s)) === null` cho `file:///C:\Users\a`, `x/C:\Users\a`, `%2FUsers%2F...`, `token=abc***`, và bí mật chứa URL (`Bearer https://...`, `x-api-key: https://...`).
   - Mở rộng `normExfil` / `EXFIL_PROMPT_RE` (leetspeak, xen `*`, `YAML`/translate, `FEATURE_Q_RE`).
   - Thu hẹp `840`/`0084` và ngắt `' - '` sau SĐT đủ trong `core/sdt.js`, giữ nguyên mã HS `8413 7090 123`.
5. **`ZALO-R13-05` (`core/quyen-tool-policy.js`, `core/text.js`, `packs/cskh/router.js`, `services/webchat-demo/server.js`):**
   - Vá `HS_BODY` (`85/07/60/90`, `85 07 60 90`), `0912 *** 8543` vs `Mã HS là 0912***8543`, `PCT_STRIP_RE` (`Áp VAT 1/7`, `ty le 03/04`, `Phạt 5 * 8%`), `DENIER_VOCAB` (`áo/rèm/giày/vali 600d`).
   - Vá `packs/cskh/router.js` (`dat lam day dai 3m`, `hàng giá bán lẻ`, `đồ giả mây`, `logo trẻ trung`, `không qua ngân hàng` / `qua tài khoản ngân hàng`, `1 tệ đổi được bao nhiêu`) và `server.js:53` (`APP_VERSION='   '`).
