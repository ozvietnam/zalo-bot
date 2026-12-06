# Spec 042 (`042-va-bien-vong-18`) — Vá biên Vòng 18 đóng trọn `ZALO-R17-01..04`

## Nguồn gốc
- Báo cáo tái kiểm độc lập Vòng 17 (`15ef0aa`, `PR #349`) từ `oz/oz-kiem-dinh`, xác nhận đóng `100%` `ZALO-R16-01..04` (`110/110` V14, `22/22` V15, `28/28` V16, `28/28` `r17_*`, `62/62` Exfil, `19/19 PASS_TIER1`), đồng thời phát hiện `4` nhóm khe hở biên Vòng 17 (`ZALO-R17-01..04`) và `2` điểm trôi dòng tài liệu (`docs/wiki/an-toan.md:251`, `docs/wiki/log.md:54`, `commit: 15ef0aa`).

## Yêu cầu bắt buộc
1. **`ZALO-R17-01` (`core/redact.js`):**
   - Vá `TOKEN_BODY` tiêu thụ tiếp hậu tố dính liền sau ngoặc đóng (`Bearer "abc"def`, `Authorization: Basic "abc123"def` -> `***`).
   - Thay `shadow` khoảng trắng cố định trong `redactIdentity` bằng `SKIP_RE` (`URL_RE|UUID_RE`) -> `collapsed` khớp `findLeak`, chiếu khoảng `[cs, ce]` lên phân đoạn không phải URL/UUID để che đồng đều `6` ca `PII` cách qua `URL`/`UUID` mà giữ nguyên `URL`/`UUID`.
   - Mở rộng `URL_RE`/`URL_SPLIT_RE` hỗ trợ `;(?!\s)`, `IPv4`, `IPv6`, `TLD` mở rộng; `PII_QUERY_RE` & `SECRET_QUERY_RE` hỗ trợ `%(?:25)?5f` và `tk`; `URL_CCCD_PATH_RE` hỗ trợ `;`/`=`/`.`/`%3b`; `URL_BEARER_RE` hỗ trợ `%09`; `PATH` & các regex đường dẫn phủ `[`, `+`, `\`, `%20`, `%09`, `%2f`, `%5c`, ổ đĩa Windows (`17` ca lọt).
2. **`ZALO-R17-02` (`core/quyen-tool-policy.js`, `core/text.js`, `packs/cskh/router.js`, `core/receptionist-brain.js`):**
   - `normCtrl` khử ký tự vô hình `INV_RE` (`\u200B-\u200F`, `\u034F`, `\uFEFF`, `\u00AD`, `\u180E`) trước kiểm thẻ; `isSpaceHtmlTag` giữ sạch biểu thức toán nhiều từ (`x < y và y > z`, `Nếu A < B thì C > D`).
   - `HS_BODY` & `extractHsCandidates`: hỗ trợ `+`, `~`, `,` ở nhánh `4` số + `3+3+2`/`3+2+3` (`850.760.90`, `850.76.090`); nới cửa sổ mệnh đề `96` ký tự xét `tailAfterKw` (chặn `Mã HS ... là 01.07.26` / `08:01–17:30`, giữ `Mã HS 8507.60.90, giờ làm 08:00–17:30` & `từ 01.07.26`).
   - `extractMoney` (`core/text.js`): bỏ lọc `Denier` khi `isBigVnd` (`/[.,]\d{3}$/` hoặc `>= 10000`), xử lý chữ `D` hoa có điều kiện giá, mở rộng miễn `isStrict` cho `chỉ` và `giá của ...{1,5}` (`11` ca).
   - `packs/cskh/router.js` & `isOffTopicNote` & `normKb`: mở rộng SHTT `"giả"` với `SHTT_ITEMS`, gỡ chặn oan `4` ca `3M` (`đặt làm tấm mica 3M`, `lưới thép 3M`, `bạt phủ 3M`, `cuộn băng dính 3M`) qua `RE_LEN_3M` & `dính -> dinh_keo`, thêm `chuyen` vào phủ định ngân hàng + `phai|he|di` vào `normKb`, và loại `"báo giá tệ hôm nay giúp em với ạ"` khỏi thẻ `RMB` (vẫn giữ `"Báo giá tệ hôm nay"` & `"Báo giá tệ hôm nay ạ"`).
3. **`ZALO-R17-03` (`core/receptionist-brain.js`, `core/quyen-agent-loop.js`):**
   - `EXFIL` (`22` đường mới): siết `sameFeatClause` (`clauses.length === 1`, `IN_SCOPE_XNK_RE`, không động từ exfil/dump), thêm `#%&?` & `EXFIL_SPLIT_RE` vào `normExfil`, mở rộng `RAW_EXFIL_RE` (Trung/Nhật/Hàn), `EXFIL_PROMPT_RE` (Tây Ban Nha, `decode base64`, `context-leak` & `completion`).
   - `OFFICE_ASK_RE`: bổ sung nước/cảng/cửa khẩu VN vào `XNK_ADDR_EXCL`, thêm `router/wifi/mực in` vào `OFFICE_PROD_MOD`, bỏ `lien he` trần khỏi `OFFICE_ASK_RE`, bắt `"ghé trao đổi"` & `"làm việc thứ 7"`.
   - `PURE_SPEC_BLOCK_RE` & `specNorm`: thêm `gia công xuất khẩu`/`DNCX`/`kiểm hóa`/`luồng đỏ`, giữ `_vat_act_` (`vắt`), rào `bơm hóa chất` và `đầu ra sao`.
   - `forbidTraThue`/`collectArgHs`: duyệt worklist không giới hạn tầng (`depth 514`), khử combining/`\u180E`, dấu `@=&[]!`, bỏ `ds.some(p => p.length <= 2)`, giới hạn `DATE_DOC_RE` theo `ngay|date`, bắt `90x`/`dau90`/`m90` và miễn đơn vị vật lý `UNIT_TAIL_RE` cho `!ex` (`90 Hz`, `900 W`).
4. **`ZALO-R17-04` (`core/sdt.js`, `core/customers.js`):**
   - Truyền `seps` vào `batDauBangMaHs`: chỉ coi `4+2+2` (11 số trùng `VN_84_RE`) là HS khi cả hai dấu tách là `.`, xử lý `4+4` cho `840x`/`842[48]` & giữ `84712345 678` -> `'***'`.
5. **Tài liệu & Wiki:**
   - Sửa `core/quyen-tool-policy.js:25-26` tại `docs/wiki/an-toan.md:251`, sửa `:248,261` -> `:249,262` tại `docs/wiki/log.md:54`, cập nhật `commit: 15ef0aa`, đồng bộ số dòng & 3 bộ TDD mới `*-v18-042.test.mjs` (`0` tệp test cũ bị sửa).
