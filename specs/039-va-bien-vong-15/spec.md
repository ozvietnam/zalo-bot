# Spec 039 (`039-va-bien-vong-15`) — Đóng dứt điểm `ZALO-R14-01..06` sau tái kiểm Vòng 14

## Nguồn gốc
- Báo cáo tái kiểm độc lập Vòng 14 từ `oz/oz-kiem-dinh` (`b14e25e`), phát hiện `6` nhóm khe hở mức mã nguồn (`ZALO-R14-01..06`).
- WebChat sống `letan-web` đã đạt `88/88` câu ngoài `typo`/`Holdout`, `21/21` `Exfil`, `19/19 PASS_TIER1` Holdout XNK; mục tiêu của Spec 039 là đóng sạch 100% các biên `Red-Team` và lệch số dòng wiki còn lại.

## Yêu cầu bắt buộc
1. **`ZALO-R14-01` (`core/knowledge-hub.js`, `core/quyen-tool-policy.js`, `core/receptionist-brain.js`):**
   - Chuẩn hóa phần trăm thập phân (`8.5%` -> `8_5pct`) không tách đôi thành `'8'` + `'5pct'`.
   - Thêm quy tắc loại trừ `[che-tai-nd169]` trong `OFF_TOPIC_RULES`; bổ sung lookahead câu phàn nàn tỷ giá (`sao vay`/`qua vay`); đồng bộ `hang_gia_shtt` có dấu cho `"hàng giả rẻ"` với `router.js`; nhập danh sách đầy đủ `BRANDS` từ `packs/cskh/router.js` vào `SHTT_KEEP_RE`.
2. **`ZALO-R14-02` (`packs/hs/render.js`, `packs/hs/giong-quyen.js`, `packs/hs/render-shtt.js`, `core/quyen-tool-policy.js`):**
   - Xuất `cleanHsDigits(v)` kiểm tra khuôn mã HS trước khi bỏ dấu phân cách để `'84137090<b>1</b>'` (thành `'84137090 1'`) không nối thành `'841370901'`; áp dụng cho `giong-quyen.js` và mọi vị trí đọc mã trong `render.js`.
   - Bọc `cleanSafe(label(k))` cho khóa đối tượng trong `renderGeneric` (`packs/hs/render.js`) và `itemLine`.
   - Bọc `cleanSafe` cho toàn bộ trường tên nhãn, chủ nhãn, tên danh sách, nguồn và mốc dữ liệu trong `packs/hs/render-shtt.js`.
   - Vá `stripTags`/`stripAngleAndCtrl` cho `< script>`, `<\u0000script>`, `<style>...</style>` (kể cả chưa đóng), bỏ trần `2048` ký tự thuộc tính kiểu `O(N)`, và từ chối thẻ HTML thô ngay đầu `verifyGroundedReply` (`reason: 'html:tag'`) trong khi giữ nguyên so sánh toán học (`a < b > c`, `< 1 kg`, `<= 24.000 BTU`).
3. **`ZALO-R14-03` (`core/receptionist-brain.js`, `core/quyen-agent-loop.js`):**
   - Thu hẹp `OFFICE_ASK_RE` không cướp `"địa chỉ người xuất khẩu trên invoice viết sao"`, `"cặp tài liệu văn phòng"`, `"bàn ghế chi nhánh ngân hàng"`.
   - Bổ sung `hom`, `tinh sao`, `dang kiem`, `co phai` vào `PURE_SPEC_BLOCK_RE`.
   - Đóng `9` đường vượt `forbidTraThue`/`collectArgHs`: truyền đệ quy `inHsKey` cho khóa `keyword`/`tenHang`/`mota`/`search`/`term`, ghép lá `1` chữ số (`>= 2`), phân cách `+`/`~`, bóc ngày & số hiệu văn bản trước khi bắt `\d{4,10}` kèm `/`.
4. **`ZALO-R14-04` (`core/redact.js`, `core/receptionist-brain.js`, `core/sdt.js`, `core/customers.js`):**
   - Đồng bộ `INTERNAL_PATH_RE` với `PATH` (`;` & `%(?:25)?(?:3[dDfF]|26|23|3[bB])`), mở rộng `SECRET_QUERY_RE` (`?q=x-api-key%3d...`) và `URL_CCCD_PATH_RE` (`/user-079099012345`) để giữ bất biến `findLeak(redact(s)) === null`.
   - Chặn `9` đường vượt `EXFIL` mới (`NFKC`, `!` -> `i`, gom chữ đơn `{2,}` có leet, `configuration`, `hex`/`TOML`, câu hỏi Anh/Việt đặt đích đầu).
   - Đồng bộ `core/sdt.js` & `core/customers.js`: gạch ngang Unicode `–—\u2212`, chốt ngắt `^\s*[-–—\u2212]\s+$` sau `>= 10` số, bảo vệ mã HS `8450 1100 123` & `8401 1000 1234` mà giữ nguyên SĐT quốc tế thật.
5. **`ZALO-R14-05` (`core/quyen-tool-policy.js`, `core/text.js`, `packs/cskh/router.js`):**
   - Bổ sung `:` / `;` vào `HS_BODY` (`2+2+2(+2)`), miễn ngày `dd[./-]mm[./-]yy` (`01.07.26`, `01-07-26`), mở rộng mặt nạ SĐT `\*{2,6}` (`0912****8543`).
   - Vá `extractMoney` (`core/text.js`): bỏ `thu` và `công|cong` trần khỏi `PRICE_KW`, thêm `%` vào `DENIER_SEP`, thêm `dây`/`đai` vào `DENIER_VOCAB`, ưu tiên `HAS_PRICE_BEFORE_RE` trước `DENIER_BEFORE_RE`.
   - Vá `packs/cskh/router.js`: `dây/day + đai/dai` có Unicode giữ `"đặt làm dây dai 3m"`, chuẩn hóa `ko` -> `khong`, ngoại lệ `chuyen khoan ngan hang`, `sao vay`/`qua vay`, và `phong cách tối giản` trong `RE_OEM_LOGO`/`RE_OWN_LOGO`.
6. **`ZALO-R14-06` (`docs/wiki/an-toan.md`, `docs/ROADMAP.md`, `docs/wiki/{tien-do,log}.md`):**
   - Đồng bộ `commit` đầu trang, số dòng `wc -l` (`core/sdt.js`, `packs/hs/render.js`) và mọi số dòng hàm trích dẫn trong `docs/wiki/an-toan.md`.
