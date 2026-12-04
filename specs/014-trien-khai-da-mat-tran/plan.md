# Kế Hoạch Kiến Trúc 014 — Hợp Nhất Đa Mặt Trận

## 1. Cấu trúc tệp mới và cập nhật
| Thành phần | Tệp | Dòng | Vai trò |
|---|---|---|---|
| Router đầu ra đa kênh | `channels/multi-channel.js` | 124 | Định tuyến `deliver` / `deliverVoice` theo tiền tố phòng (`web:`, `oa:`, `fb:`, `zalo_personal:`, `fb_personal:`) |
| Chuẩn `deliver` các kênh | `channels/{web-chat,zalo-oa,messenger,zalo-bot}.js` | `< 270` | Cung cấp `deliver` để loại bỏ mọi lời gọi gửi trực tiếp ngoài `core/gate.js` |
| Webhook đa tài khoản | `core/omnichannel-webhooks.js` | 211 | Nhận webhook Messenger Fanpage & Zalo OA theo `:accountId`, chặn người loại trừ, bắt `isEcho` |
| Đầu nối Nick cá nhân | `core/personal-bridge-gateway.js` + `services/personal-bridge/server.js` | 165 / 233 | Nhận/gửi cầu nối Nick chính chủ tách tiến trình, chống lặp `idemKey` |
| Giao diện Bàn Lễ Tân | `public/reception/index.html` + `public/reception/app.js` | 164 / 236 | Giao diện 3 cột không `innerHTML`, SSE, hỗ trợ `?embed=1` & `?demo=1` |
| Máy chủ hợp nhất | `services/omnichannel/channels-setup.js` + `services/omnichannel/server.js` | 200 / 256 | Hub chạy mọi kênh, `/ban-le-tan`, `/api/brain/ai-live-v1`, `/api/staff/*`, `/health`, `/metrics`, sao lưu |
| Livesite & cầu nối não | `services/webchat-demo/neural-wiring.js` + `services/webchat-demo/server.js` | 178 / 284 | Chia sẻ `buildOmnichannelAdapters`, hỗ trợ `ZALO_BOT_NAO_KEY`, mở `/ban-le-tan` Demo |

## 2. Luồng vận hành & kiểm chứng
- Chia nhỏ thành `T1401`, `T1402`, `T1403` phát triển song song trên git worktree cô lập rồi gộp hợp nhất + hoàn thiện `T1404` & `T1405`.
- Toàn bộ kiểm thử xác minh 4 cổng: `node scripts/kiem-wiki.mjs --nghiem`, `npm test`, `npm run eval`, `node scripts/qa-that.mjs --mock` và kiểm toán độc lập chỉ đọc `zalo-bot-auditor`.
