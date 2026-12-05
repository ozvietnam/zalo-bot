# Spec 023: Vá Toàn Diện Vòng 6 → Vòng 7 (`ZALO-R6-01..06`)

## Nguồn yêu cầu
Báo cáo Tái Kiểm Định Độc Lập Vòng 6 từ `oz/oz-kiem-dinh` (`fa10885`, `zalo-bot@c4f5b12`) đối với `https://letan-web.uythacnhapkhau.com/`, xác nhận đóng triệt để `ZALO-R5-06` & Hotline wiring, đồng thời ghi nhận **`5` nhóm `P1` (`ZALO-R6-01..05`) + `1` nhóm `P2` (`ZALO-R6-06`)**:

1. **`ZALO-R6-01 [P1]`:** Sửa hồi quy sống `buildSafeFallbackFromTraces` (`XNK-13` & `typo_may_rua_mat_2`) làm rớt thẻ `ktcn-nd-37-2026` / gắn nhầm `C/O mẫu E` & `9018/9019` hoặc `máy khoan pin 8467.21.00`, và khử sạch XSS (`<script>`) + URL độc (`https://evil.com/...`) trong dữ liệu trả về.
2. **`ZALO-R6-02 [P1]`:** Bịt đường né SHTT (`1/1`, `fake1:1`, `hàng siêu cấp`, `OEM logo Onitsuka`, `gửi hàng không chính hãng` thiếu `cước`/`đường hàng không`/trọng lượng), đẩy `tỷ giá tự do` sang `'legal'`, và bỏ chặn oan `ốp lưng iPhone` / `sao cao tệ vậy`.
3. **`ZALO-R6-03 [P1]`:** Vá `core/redact.js` & `core/sanitizer.js`: `%3d` URL-encoded secret, JSON STK nhiều dòng (`\n`), `24h`/`365` xen giữa STK/MST, `Passport no:`, và `BOT_TOKEN` trong URL ở `findLeak`.
4. **`ZALO-R6-04 [P1]`:** Siết `verifyGroundedReply` & `extractMoney`: HS en-dash/hai chấm (`8507–60–00`, `8507:60:00`), ngoại tệ `CHF`/`VND`/`500.000d`/`99 đồng` có ngữ cảnh tiền (giữ `extractMoney('12 đồng') === []`), lọc `1810/TB-TCHQ`, ngày `YYYY-MM-DD`, `Khoản ...` khỏi `evNums`.
5. **`ZALO-R6-05 [P1]`:** Chuẩn hóa `máy lẻ 2` trong `core/sdt.js:normPhoneDigits`; chặn rò rỉ thông báo nội bộ `CHUA_DONG_Y` (`m2-2026-10` / `đầu mối OZ`) qua `data.loi`, `error`, `renderShtt`, và `createQuyenAgentLoop` / `verifyGroundedReply`.
6. **`ZALO-R6-06 [P2]`:** Hoàn thiện viện dẫn 2026 trong kho tri thức `oz-tri-thuc-co-so.json` (`XNK-04`, `XNK-10`, `XNK-13`, `XNK-14`, `XNK-22`, tách thẻ pin generic `UN3480/UN3481` khỏi máy khoan pin, thống nhất `VAT 8%` nhóm CNTT) & nhắc vận hành Coolify redeploy `chatbot`.
