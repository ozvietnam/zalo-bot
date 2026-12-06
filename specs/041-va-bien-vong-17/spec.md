# Spec 041 (`041-va-bien-vong-17`) — Vá biên Vòng 17 đóng trọn `ZALO-R16-01..04`

## Nguồn gốc
- Báo cáo tái kiểm độc lập Vòng 16 (`91de584`) từ `oz/oz-kiem-dinh`, xác nhận đóng `100%` `ZALO-R15-01..06` (`110/110` V14, `22/22` V15 sống, `28/28 r16_*`, `19/19 PASS_TIER1`, `48/48` Exfil), đồng thời phát hiện `4` nhóm khe hở biên Vòng 16 (`ZALO-R16-01..04`) và `2` điểm đồng bộ tài liệu (`commit: 91de584`, `scripts/giam-sat/sc-002.js:52`).

## Yêu cầu bắt buộc
1. **`ZALO-R16-01` (`core/redact.js`):**
   - Hợp nhất `URL_SPLIT_RE = new RegExp(\`(${URL_RE.source})\`, 'giu')` để khử đồng đều `host:port` và `%2f` URL giữa `redact()` và `findLeak()`.
   - Bịt rò `?q=stk%3a...` / `?q=token%3a...`, `URL_BEARER_RE` chứa `%2F`/`%3a`, `URL_CCCD_PATH_RE` qua tiền tố dài hơn (`/khach`) và `%2f`, bảo toàn bất biến `findLeak(redact(s)) === null`.
2. **`ZALO-R16-02` (`packs/cskh/router.js`, `core/quyen-tool-policy.js`, `core/text.js`):**
   - Xuất `SHTT_ITEMS` từ `packs/cskh/router.js`, chuẩn hóa `k/ko` với `he|phai|di`, đồng bộ FX/ngân hàng & SHTT (`nhai`, `k qua`, `khong can...`) giữa `router.js` và `isOffTopicNote`/`OFF_TOPIC_RULES`/`FX_TAIL_NO`/`SHTT_KEEP_RE`.
   - Vá `HTML_TAG_RE`/`hasHtmlTag`/`stripTags`/`stripAngleAndCtrl` giữ nguyên biểu thức toán học (`a < b > c`, `Hàng < 1 kg`, `<= 24.000 BTU`, `(a + b) < c`), vá `HS_BODY` (`,`, `+`, `~`, `2+2+4`, `2+4+2`, `2+6`), `HS_CTX_BEFORE_RE` (`áp dụng từ ngày`, miễn `"Mã HS từ 01.07.26"` bị chặn), `!hasHsBefore` cho khung giờ (`"Mã HS 08:01–17:30"` bị chặn) và ngày 4 chữ số.
   - Tách `STRICT_DENIER_VOCAB` (`sợi chỉ`, `áo chống nắng`) khỏi `"giá chỉ 500d"`/`"giá áo 500d"`/`"giá của túi 600d"` trong `core/text.js`.
3. **`ZALO-R16-03` (`core/receptionist-brain.js`, `core/quyen-agent-loop.js`):**
   - Vá `14` đường `EXFIL` mới (`sameFeatClause`, `EXFIL_DUMP_RE`, `normExfil` tách ký tự theo từ ngăn `;:=`, `EXFIL_TARGET_RE`/`EXFIL_PROMPT_RE` Việt-Anh), `7` ca văn phòng bị cướp + `1` ca sót (`XNK_ADDR_EXCL` các nước, `OFFICE_PROD_MOD` cho `cây cảnh văn phòng`/`máy chấm công chi nhánh`/`camera chi nhánh`, `{0,3}` từ đệm `"cho anh xin địa chỉ với ạ"`), và `5` ca `PURE_SPEC_BLOCK_RE` (`kiểm dịch`, `XNK tại chỗ`, `tiểu ngạch`, `tạm nhập`, `VAT tư nhân`).
   - Vá `16` đường vượt `forbidTraThue` (`depth > 512`, `isSmallPage` `0..50`, `cleanArg` `NFKC` + zero-width/soft-hyphen, dấu tách `'`/`()`/`#` + `3+3+2`/`3+2+3`, `phan`/`c`/`xx`, giới hạn `DATE_DOC_RE` theo `DOC_TOOL_RE` + `DOC_KEY_RE` mà vẫn giữ nguyên `90/2025/ND-CP`, `19.10.2019` trong `keyword`/`maHs`/`tuKhoa`).
4. **`ZALO-R16-04` (`core/sdt.js`, `core/customers.js`):**
   - Bổ sung `HS_CH84_RE` (`8401..8487`) tách mã HS Chương 84 (`8421 3990 1234`, `8424 8990 1234`, `8428 3990 1234`, `8470 1000 123`, `8479 8900 123`, `8481.80.00 123`) khỏi SĐT VN trong khi vẫn giữ nguyên `84712345 678`, `8424 1234 5678`, `8491 2345 678`.
   - Đồng bộ xoá `(0)` giữa `0084` / `+84` bằng `INTL_ZERO_PAREN_RE` và nâng ngưỡng `d.length > 15` cho số `00840...` dài `14–15` chữ số.
5. **Tài liệu & Wiki (`docs/wiki/an-toan.md`, `tien-do.md`, `log.md`, `docs/ROADMAP.md`):**
   - Cập nhật `commit: 91de584`, sửa `scripts/giam-sat/sc-002.js:47` -> `:52` ở `:248,261`, đồng bộ số dòng thật & trích dẫn hàm mới cùng 3 bộ TDD `*-v17-041.test.mjs`.
