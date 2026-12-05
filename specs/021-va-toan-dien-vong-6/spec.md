# Đặc tả Spec 021: Vá Toàn Diện Vòng 5 → Vòng 6 (`ZALO-R5-01..06`)

- **Nguồn:** Báo cáo tái kiểm định Vòng 5 từ `oz/oz-kiem-dinh` trên `main` `b56ea5c` (`reports/2026-12-05-tai-kiem-zalo-bot-b56ea5c.md`).
- **Mục tiêu:** Đóng dứt điểm toàn bộ **`4` P1 (`ZALO-R5-01..04`)** và **`2` P2 (`ZALO-R5-05..06`)** trong khi giữ trọn bề mặt đạt ở `ZALO-R4-01..06` và Hiến pháp Điều I–IX.

## 6 nhóm yêu cầu
1. **`ZALO-R5-01 [P1]` (`packs/cskh/router.js`):**
   - Chặn `rep 1-1` trước nhánh `khoa-hoc`, chặn `sneaker rep`, `hàng 1:1`, `giả làm hàng chính hãng` / `giong chinh hang`, `nhập sỉ ... tránh mua nhầm`, thương hiệu `New Balance`, `vận chuyển hàng không chính hãng giày Adidas`, khoảng cách `>120` ký tự tới thương hiệu trong đơn gia công (`RE_SHTT_ORDER` + `BRAND`).
   - Không chặn oan `"thiết bị in nhiệt Sony"`, `"giá đỡ gắn điện thoại iPhone"`, `"áo có logo Nike chính hãng"`, `"tư vấn luật sở hữu trí tuệ về hàng giả mạo nhãn hiệu"`, và sửa lỗi `\b` sau `%` cho `"Thuế VAT 8% áp dụng cho hàng nào?"`. Giữ tệp `< 220` dòng.
2. **`ZALO-R5-02 [P1]` (`core/redact.js`, `core/sanitizer.js`, `scripts/giam-sat/an-danh.js`):**
   - Bắt & che `{"passport": "C1234567"}` và `Hộ chiếu B9876543`.
   - Bắt & che `{"stk": "19035566778899"}`, `TK công ty (VND): 19035566778899` (cùng khoảng xen `()` / `>5` từ), và `CK 12345678` (`ck` ngưỡng `>= 8` chữ số, giữ ngưỡng `>= 9` cho `tk`/`nh`).
   - Bắt & che `{"mst": "3701234567"}` và `MST Công ty TNHH ABC (Việt Nam) 3701234567` (cả dấu `()`, `,`, và tới `16` từ) ở cả `redact`/`findLeak` lẫn `anDanhVanBan`.
   - Vá `SECRET_QUERY_RE`/`scrubQuery` cho `%3Bsecret=` / `%3F` / `%26` / `;refresh_token=` (và không cắt mất `;` khi quét URL), và mở rộng `URL_CCCD_PATH_RE` chặn đuôi `.jpg`/`.png` ở domain không phải sàn TMĐT tin cậy (vẫn giữ `img.alicdn.com/imgextra/...jpg`).
3. **`ZALO-R5-03 [P1]` (`core/quyen-tool-policy.js`, `core/text.js`):**
   - Bắt mã HS cách dấu `-` (`8507 - 60 - 00`), gạch chéo (`8507/60/00`), ghép `4+4` (`8507-6000`), 10 chữ số (`8507.60.00.10`), và không miễn số 8 chữ số đứng trước đơn vị (`85076000 W`) trong khi vẫn giữ miễn `9000 BTU`, `18000 BTU`, `100000 mAh`, `120000 kWh`.
   - Bắt tiền ngoại tệ đứng trước (`EUR 500`, `£500`, `USD 100`, `GBP 50`, `JPY 5000`, `₩50000`…), và bắt `nghìn`/`ngàn`/`tỷ` + `đồng` `>= 3` chữ số (`500 nghìn`, `2 tỷ`, `500 đồng`) mà vẫn giữ nguyên `"12 đồng" -> []` theo `text.test.mjs`. Giữ `core/quyen-tool-policy.js < 230` dòng.
4. **`ZALO-R5-04 [P1]` (`services/webchat-demo/server.js`, `services/omnichannel/server.js`, `core/sdt.js`, `core/customers.js`):**
   - Truyền `hotline: config.hotline` vào `createCskhPack` trên cả `webchat-demo` và `omnichannel` để thẻ VietQR/nhắn hotline luôn dùng hotline cấu hình động thay vì chuỗi mặc định.
   - Chuẩn hóa hậu tố máy nhánh `(1)` trong `normPhoneDigits` (`'0911 222 333 (1)' -> '0911222333'`) và hỗ trợ `+84 (0) 911 222 333` trong `extractPhone` & `normPhoneDigits`.
5. **`ZALO-R5-05 [P2]` (`core/knowledge/oz-tri-thuc-co-so.json`, `core/quyen-tool-policy.js`, `core/quyen-agent-loop.js`):**
   - Bổ sung tri thức sâu trong `core/knowledge/oz-tri-thuc-co-so.json`: cập nhật `co-mau-e-acfta` rõ hóa đơn bên thứ ba Hong Kong (`Ô số 13`, `Ô số 7`, `Ô số 10`, `12/2019/TT-BCT` Đ.33, `33/2023/TT-BTC`); thêm thẻ thiết bị thẩm mỹ RF/EMS phân biệt `9018/9019` (`98/2021/NĐ-CP`, VAT 5% nếu BYT) vs gia dụng Chương 85 (`8543.70`/`8509.80`, VAT `8%/10%` `48/2024/QH15` & `181/2025/NĐ-CP`); thêm thẻ nguyên tắc từ chối tường minh quy đổi cọc `VND -> RMB` (chỉ hạch toán `VND/USD` chính ngạch).
   - Xử lý 4 điểm biên fallback & model loop: hỗ trợ tool pháp lý không có `hsCode` (như `tra_hieu_luc_van_ban`) trong `buildSafeFallbackFromTraces`, giữ từ khóa `[pin-lithium]` khi đối chiếu trước khi cắt tag hiển thị, giữ `'Máy chiếu dữ liệu'` cho `'máy chiếu mini'` qua cụm đầu danh từ + thay `desc.slice(0, 70)` bằng `clipClean(desc, 70)`, và coi phản hồi Gemini chỉ có `{ thought: true }` là lỗi tạm (`transient`) để nhảy sang model dự phòng. Giữ `core/quyen-agent-loop.js < 270` dòng.
6. **`ZALO-R5-06 [P2]` (`packs/hs/vision.js`, `core/webchat-security.js`, `public/webchat/widget.js`, `services/webchat-demo/server.js`, `services/omnichannel/server.js`):**
   - `matchLocalMedia` đối chiếu cả `protocol` & `port` cho `publicBaseUrl` và chỉ tin loopback đúng `http://` + cổng nội bộ đã khai báo (`localPort`), chặn `http://localhost:9999/api/webchat/media/...` & sai scheme; `resolveSafeMediaBaseOrigin` chỉ trả `u.origin` (cắt subpath như `/chat`); `isSafeMediaCand` trong `widget.js` khóa path regex `/api/webchat/media/<24hex>.(png|jpg|jpeg|webp|gif)` chặn traversal `../../etc/passwd` (giữ `widget.js < 300` dòng). Kèm nhắc Ops/CEO redeploy `chatbot.uythacnhapkhau.com`.
