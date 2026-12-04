# Kế hoạch triển khai Spec 016

## Nguyên tắc kiến trúc & Hiến pháp
- Không thêm dependency runtime (`package.json` giữ 0 dependencies — Điều VI).
- Bảo toàn tuyệt đối một cửa gửi `core/gate.js` (`0` `.sendText(` / `.sendVoice(` ngoài `core/gate.js` — Điều I).
- Mọi tệp mới và tệp sửa trong `core/`, `packs/hs/`, `services/`, `public/` phải dưới `300` dòng (Điều VI); `test/core/wiki-no-lon-dong.test.mjs` xanh.
- Không chứa chuỗi IP nội bộ RFC1918 dạng literal trong mã nguồn/test/wiki (dùng kiểm tra toán học 4 octet ở `isPrivateIpv4Octets` — Điều IX).
- Tuân thủ `oz-coolify-env-ops`: không sửa container Coolify hay DB Coolify; giữ tách rõ nhánh livesite (`letan-web`) và container webhook (`chatbot`, chờ Redeploy từ `main`).

## Cấu trúc tệp
| Tệp | Vai trò | Giới hạn dòng |
|---|---|---|
| `core/webchat-security.js` | Hạt nhân bảo mật WebChat, HMAC session token, SSRF/DNS/IP guard, CORS, rate-limit, `/metrics` guard | < 220 |
| `core/webchat-gateway.js` | Áp dụng phiên `visitorToken`, IP rate-limit, kiểm SSRF `photoUrl`, origin an toàn | < 300 |
| `public/webchat/widget.js` | `crypto.getRandomValues` cho `visitorId`, tự động gọi `POST /api/webchat/session` & gửi token | < 300 |
| `public/webchat/landing.html` | Giao diện Lễ tân WebChat sạch cho `/` trình duyệt, `/webchat`, `/chat` | < 80 |
| `public/webchat/demo.html` | Ẩn khối demo & `/demo-api/*` khi `data-demo !== '1'` | < 210 |
| `core/config.js` | Thêm `metricsToken` (`METRICS_TOKEN`) và `webchatPublicUrl` (`WEBCHAT_PUBLIC_URL`) | < 110 |
| `core/webhook.js` | HTML landing cho `/` trình duyệt, JSON tối thiểu `{ ok, mode }` cho API, khóa `/metrics` | < 220 |
| `services/webchat-demo/server.js` | Mặc định `demoPanel = false`, `requireVisitorToken = true`, khóa `/metrics`, gom handler `/staff/` | < 300 |
| `services/omnichannel/server.js` | Mặc định `requireVisitorToken = true`, khóa `/metrics`, phục vụ `landing.html` tại `/` | < 290 |
| `core/redact.js` | Xuất `redactSecrets` (bí mật/token, giữ URL) + `redact` (thêm email, CCCD 12 số, MST, STK); cập nhật `SECRET_SHAPES` | < 80 |
| `gateway/anonymizer.js`, `scripts/giam-sat/an-danh.js` | Dùng `redactSecrets` để bảo toàn quy tắc TT105 MST / `[STK]` / `tờ khai tk` riêng | giữ nguyên cấu trúc |
| `core/quyen-agent-loop.js`, `core/quyen-tool-policy.js` | Loại `userText` / tin khách khỏi `extraEvidence` của `verifyGroundedReply` | < 260 |
| `packs/hs/vision.js` | Chặn SSRF (`validateExternalMediaUrl` + `redirect: 'error'`) & cách ly `caption` chống Prompt Injection | < 130 |
| `scripts/nghiem-thu-cong-that.mjs` | Nâng cấp chạy chế độ mặc định Production (`demoPanel=false`, `requireVisitorToken=true`) | < 180 |
| `test/core/bao-mat-kiem-dinh-016.test.mjs` | Bộ test hồi quy 5 phiếu `QA-01`, `SEC-ZALO-01..04` | < 220 |

## Bảng tự kiểm Hiến pháp (Constitution Check)
- Điều I: Đạt (`core/gate.js` vẫn là nơi duy nhất gọi `channel.sendText` / `channel.sendVoice`).
- Điều II: Đạt (Ca 5 `nghiem-thu-cong-that.mjs` chứng minh bot im 100% sau khi nhân viên tiếp quản).
- Điều III & IV: Đạt (`userText` không còn lọt vào `extraEvidence`, giữ log & audit che PII).
- Điều VI: Đạt (0 dependency mới, mọi tệp mới/sửa đều `< 300` dòng).
- Điều IX: Đạt (`core/redact.js` vá lỗ hổng PII & secret, `webchat-security.js` chống IDOR/SSRF/XSS/CORS/metrics leak).
