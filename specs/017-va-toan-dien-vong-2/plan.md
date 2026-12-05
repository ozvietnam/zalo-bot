# Kế hoạch triển khai Spec 017

## Nguyên tắc kiến trúc & Hiến pháp
- Không thêm dependency runtime (`package.json` giữ 0 dependencies — Điều VI).
- Bảo toàn tuyệt đối một cửa gửi `core/gate.js` (`0` `.sendText(` / `.sendVoice(` ngoài `core/gate.js` — Điều I).
- Tri thức pháp lý/thuế/thủ tục bổ sung nằm tại tệp dữ liệu chuẩn `core/knowledge/oz-tri-thuc-co-so.json` (Điều V — không nhúng bảng thuế/tri thức vào code JS).
- Mọi tệp mới và tệp sửa trong `core/`, `packs/hs/` (trừ các ngoại lệ đã ghi nhận), `packs/cskh/`, `services/`, `public/` phải dưới `300` dòng (Điều VI); `test/core/wiki-no-lon-dong.test.mjs` xanh; tách hợp lý `core/ssrf-guard.js` khỏi `core/webchat-security.js` và giữ `packs/hs/render.js` đồng bộ số dòng thật trên `docs/wiki/an-toan.md`.
- Không chứa IP nội bộ literal (`192.168.*`, `10.*`), không chứa secret thô, và giữ nguyên ràng buộc sạch chuỗi cho `core/webchat-gateway.js`, `public/webchat/widget.js`, `services/webchat-demo/server.js`, `core/receptionist-brain.js`, `packs/cskh/index.js` theo `test/core/webchat-gateway.test.mjs` & `test/core/receptionist-brain.test.mjs`.

## Cấu trúc tệp
| Tệp | Vai trò | Giới hạn dòng |
|---|---|---|
| `core/sdt.js` | Thêm `normPhoneDigits`, `DEFAULT_COMPANY_PHONES`, hỗ trợ `allowPhones` cho `cheSdt` | < 210 |
| `core/redact.js` | Dùng lại `timKhoangStk`; vá URL `#fragment`, `email/path`, `MST` có từ nối, `DOC_KW_RE`/CCCD có cách (bỏ qua UUID); xuất `redactIdentity`; bổ sung chặn `pii` trong `findLeak` | < 160 |
| `core/sanitizer.js` | Mở rộng cửa sổ từ nối `STK_SAU` không phá vỡ nhận diện mã HS / `tờ khai tk` | < 255 |
| `core/config.js` | Xuất `loadSharedConfig(env)` gom `hotline`, `companyPhones`, `bannedPatterns` dùng chung | < 120 |
| `scripts/giam-sat/an-danh.js`, `gateway/anonymizer.js` | Áp dụng `redactIdentity` chống lọt Email & CCCD (kể cả có dấu cách), giữ nguyên MST TT105 & `[STK]` | < 310 (`gateway/anonymizer.js` giữ <= 305) |
| `core/ai-live-bridge.js`, `core/memory-summary.js`, `core/erp-reception.js` | Truyền `allowPhones` chuẩn để không che mất hotline OZ | < 260 |
| `packs/hs/render.js`, `packs/hs/flow-photo.js` | Lọc PII ở `tenHang` & kết quả OCR trước khi trả về các kênh Zalo/OA/Messenger | `flow-photo.js` < 100; cập nhật số dòng `render.js` trong `an-toan.md` |
| `core/ssrf-guard.js` | Hạt nhân chống SSRF tách riêng: parser IPv6 8 hextet, IPv4 reserved, chuẩn hóa FQDN dấu chấm cuối, `validateExternalMediaUrl`, `pinnedDownloadMedia` (`node:https` ghim IP) | < 170 |
| `core/webchat-security.js` | Tái xuất hàm SSRF từ `ssrf-guard.js`, sửa `isIP()` nhánh fallback `resolveClientIp`, giữ CORS/HMAC/metrics | < 190 |
| `packs/hs/vision.js` | Dùng `pinnedDownloadMedia` khi tải mạng thật để chặn 100% TOCTOU DNS Rebinding | < 125 |
| `core/identity-stitch.js` | Tách `lead_phone` (chưa xác thực, không `relinkAll`/không chiếm `phone`) và `verifyPhone` đã xác thực; bảo toàn hotline OZ | < 245 |
| `core/webchat-gateway.js` | Truyền `phoneVerified: false` khi WebChat chưa OTP; ẩn `profile` khi `!exposeProfile`; siết `MEDIA_URL_PART_RE`; giữ hotline OZ | < 299 |
| `core/knowledge/oz-tri-thuc-co-so.json` | Bổ sung 5 thẻ tri thức 2026 chuẩn hóa (VAT `31/12/2026`, Pin Lithium `8507`, KTCL `9503` vs `8516.60.90`, SHTT OEM, LCL `39/2015/TT-BTC`) | dữ liệu JSON |
| `core/knowledge-hub.js` | Lọc stop-word tiếng Việt trong `buildQueries`, nâng chất lượng truy xuất FTS5 | < 195 |
| `core/receptionist-brain.js` | Định tuyến câu hỏi pháp lý/KTCL/SHTT/VAT/LCL sang `hs_agent` trước `routeCskh`; bọc `<ngu_canh_khach_khong_tin_cay>`; giữ hotline OZ | < 225 |
| `packs/cskh/router.js`, `packs/cskh/index.js`, `packs/cskh/neural-hook.js` | Chặn bắt nhầm câu hỏi pháp lý thành `rfq`/`bao-cuoc`; từ chối gia công/ủy thác hàng giả mạo nhãn hiệu; lọc PII `productName`/`safeMon` | < 225 mỗi tệp |
| `core/quyen-agent-loop.js`, `core/quyen-tool-policy.js` | Bọc `<ngu_canh_khach_khong_tin_cay>`; nới trần nạp ghi chú tri thức; luật trả lời đủ nhiều mặt hàng; bỏ qua năm `2010..2039` khi kiểm mã HS | < 270 mỗi tệp |
| `public/webchat/widget.js`, `public/webchat/demo.html`, `public/webchat/landing.html` | Vá UX 403/429/500, tự làm mới phiên, chỉ báo đang gõ, bỏ câu chào giả lệch đếm tin, bỏ SĐT ở chip, responsive mobile không tự mở đè | < 299 (`widget.js`), < 210 (`demo.html`) |
| `services/webchat-demo/server.js`, `services/omnichannel/server.js`, `services/webchat-demo/neural-wiring.js` | Dùng `loadSharedConfig`, truyền `bannedPatterns` vào `gate`, truyền `companyPhones`, bật `exposeProfile: demoPanel`, trả `landing.html` ở `/` khi `!demoPanel` | < 299 |
| `test/core/bao-mat-kiem-dinh-017.test.mjs` | Bộ kiểm thử hồi quy trọn gói 8 phiếu `ZALO-R2-01..08` | < 280 |

## Bảng tự kiểm Hiến pháp (Constitution Check)
- Điều I: Đạt (0 `.sendText` / `.sendVoice` ngoài `core/gate.js`).
- Điều V: Đạt (tri thức 2026 nằm tập trung tại `core/knowledge/oz-tri-thuc-co-so.json`).
- Điều VI: Đạt (0 dependency mới; tách `core/ssrf-guard.js` giữ toàn bộ tệp chỉnh sửa/tạo mới `< 300` dòng; ghi nhận số dòng mới nếu thay đổi `packs/hs/render.js`).
- Điều IX: Đạt (che toàn diện Email/CCCD/MST/STK/URL fragment kể cả kênh Zalo/OA/Messenger và Gemini/AI Studio; bảo toàn hotline OZ; đóng SSRF TOCTOU & IDOR `identityStitch`).
