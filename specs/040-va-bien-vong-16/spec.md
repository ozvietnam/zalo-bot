# Spec 040 (`040-va-bien-vong-16`) — Đóng dứt điểm `ZALO-R15-01..06` từ Tái kiểm Vòng 15

## Nguồn gốc
- Báo cáo tái kiểm độc lập Vòng 15 (`9bfb023`) từ `oz/oz-kiem-dinh`, phát hiện `6` nhóm khe hở/hồi quy sâu (`ZALO-R15-01..06`) bên cạnh kết quả `110/110` V14, `22/22` V15 sống, `30/30` Exfil và `19/19 PASS_TIER1`.

## Yêu cầu bắt buộc
1. **`ZALO-R15-01` (`core/quyen-tool-policy.js`, `core/receptionist-brain.js`, `packs/cskh/router.js`):**
   - Bổ sung `/^\d+_\d+pct$/` vào `isAnc` trong `buildSafeFallbackFromTraces` (`"thuế 8.5%"` hết rơi `EMPTY_FALLBACK`).
   - Chặn phàn nàn tỷ giá `"báo giá tệ hôm nay sao thế"`, `"giá tệ hôm nay thế"`, `"giá tệ hôm nay sao"` (giữ `"tệ hôm nay thế nào"`).
   - Đồng bộ `(?:hang|do|loai)\s+nhai|nhap\s+hang\s+nhai` vào `OFF_TOPIC_RULES` SHTT.
2. **`ZALO-R15-02` (`core/quyen-tool-policy.js`, `packs/hs/render.js`, `packs/hs/render-shtt.js`):**
   - Vá `HTML_TAG_RE` bắt `<img/src=...>`, `<input autofocus...>`, `<div >...`, `< p >...`, `< a href=...>`, `<!--...-->`, `<!DOCTYPE html>`, `<?xml ...?>`; đồng bộ `stripAngleAndCtrl` & `CTRL_RE` (`'84137090\u00001'` -> `'84137090 1'`), cộng phòng thủ ở `cleanHsDigits` (`packs/hs/render.js`) và `cleanSafe` cho `nhomNice` (`packs/hs/render-shtt.js`).
3. **`ZALO-R15-03` (`core/receptionist-brain.js`, `core/quyen-agent-loop.js`):**
   - Tinh chỉnh `OFFICE_ASK_RE` không cướp `"laptop văn phòng"`, `"địa chỉ kho hàng bên Trung Quốc"`, `"pin chạy mấy giờ"` mà vẫn nhận `"cho xin địa chỉ ạ"`, `"địa chỉ cty"`.
   - Bổ sung `vat_tax`, `tuan|quy`, `khai bao`, `hoa chat`, `tien chat`, `hang cam nhap khau`, `phi mau dich` vào `PURE_SPEC_BLOCK_RE`.
   - Đóng `12` đường vượt `forbidTraThue` / `collectArgHs` (`"9.0.1.9"`, `"9 0 1 9"`, `"9*0*1*9"`, `"9019/2025/ND-CP"`, `"19.10.2019"`, `"/90"`, `"1/90.19.10"`, `"nhom90"`, `"chuong90"`, `{ product: "90" }`, `{ maSoHs: "90" }`, độ sâu lồng `> 8`).
4. **`ZALO-R15-04` (`core/redact.js`, `core/receptionist-brain.js`, `core/sdt.js`, `core/customers.js`):**
   - Khôi phục bất biến `findLeak(redact(s)) === null` khi từ khóa PII (`tk`/`stk`/`mst`/`passport`/`cccd`) ngăn bởi `URL`/`UUID`, thêm `=`/`3d` ở `PII_QUERY_RE`, mở rộng `URL_CCCD_PATH_RE`, vá `file%3a/Users`, `%3a%5cUsers`, `q%2fUsers`, `;Bearer+` (`core/redact.js`).
   - Chặn `25` đường vượt `EXFIL` mới (`RAW_EXFIL_RE` tiếng Trung, `\u0131` Thổ Nhĩ Kỳ, `,`/`+`/`!`, từ ghép Việt linh hoạt, `tool noi bo`, câu hỏi bị động lập trình Việt, `system message`, `safety/internal guidelines`, `text/words above`, `Base64`/`ROT13`, tiếng Pháp).
   - Đồng bộ `core/sdt.js` & `core/customers.js`: `.normalize('NFKC')`, siết `keep8471` chỉ giữ `84712345`, ngắt gạch nối `- 8` / `-5` đồng nhất, bảo vệ mã HS `4+4` đầu `842x` (`8421 2100 1234`, `8428 1000 1234`).
5. **`ZALO-R15-05` (`core/quyen-tool-policy.js`, `core/text.js`, `packs/cskh/router.js`):**
   - Hỗ trợ `:`/`. ` hỗn hợp ở `HS_BODY` (`85:07.60.90`, `85:07:60`), siết miễn giờ/ngày/SĐT che khi có nhãn `"Mã HS..."`.
   - Tách `STRICT_DENIER_VOCAB` vs `SOFT_DENIER_VOCAB` trong `extractMoney` (`core/text.js`): `"giá túi 600d"` -> `[]`, `"giá vải oxford 600d là 50k"` -> `[50000]`, `"giá 1 cái áo 500d"` / `"giá bán là 500d một cái áo"` -> `[500]`.
   - Bổ sung `không cần qua`, `không thông qua`, `k qua` ngân hàng & `"giá tệ hôm nay thế"`/`"sao"` ở `router.js` và `quyen-tool-policy.js`.
6. **`ZALO-R15-06` (`docs/wiki/an-toan.md` & wiki + ổn định timer test):**
   - Cập nhật `commit: 9bfb023` trên `docs/wiki/{an-toan,tien-do,log}.md`, sửa chính tả `"phụ thuộc"`, đồng bộ toàn bộ trích dẫn dòng thật ở `docs/wiki/an-toan.md`, và nới ngưỡng wall-clock `50 -> 250ms` ở `grounding-v11..v13`.
