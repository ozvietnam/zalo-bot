# Đặc tả 014 — Triển Khai Đa Mặt Trận & Bàn Lễ Tân Hợp Nhất (`T1401`–`T1405`)

> **Trạng thái:** Hoàn thành code + test + gate (Pha 0 + phần Đèn Xanh/Vàng Pha 1 & Pha 2) · **4 Chốt Đèn Đỏ** bàn giao CEO/QT kích hoạt.
> **Mục tiêu:** Hợp nhất luồng nhận/gửi 6 mặt trận (`web-chat`, `zalo-bot`, `zalo-oa`, `messenger`, `zalo_personal`, `fb_personal`) qua một cửa gửi duy nhất (`core/gate.js`), mở giao diện **Bàn Lễ Tân Đa Kênh (`/ban-le-tan`)** dùng chung cho cả Hub độc lập và iframe trong `erp-xnk`, chuẩn hóa tiến trình cầu nối nick chính chủ, và giữ nguyên 0 dependency ngoài.

## 1. Bất biến không thương lượng
- **Một cửa gửi duy nhất (Điều I):** Không có lời gọi gửi tin trực tiếp ngoài `core/gate.js`. Mọi kênh đầu ra triển khai hàm `deliver` / `deliverVoice` để `channels/multi-channel.js` điều phối qua `core/gate.js`.
- **Người trước máy (Điều II):** Sự kiện `isEcho` (Messenger, Zalo OA, Zalo/FB cá nhân) hoặc thao tác `/api/staff/convs/:id/reply` chuyển phòng ngay sang `'human'`, khiến bot im 100% (0 tin chen ngang).
- **Bảo vệ tệp cốt lõi:** Không sửa `server.js`, `core/gate.js`, `core/gate-decide.js`, `packs/hs/*`, `core/channel-accounts.js`, `Dockerfile`, `.github/workflows/*`, `.specify/memory/constitution.md`.
- **An toàn dữ liệu & giới hạn kích thước (Điều VI, IX):** 0 thư viện ngoài; mọi tệp `.js` lõi/dịch vụ `< 300` dòng; không `innerHTML` trên UI `/ban-le-tan`; không IP nội bộ, khóa bí mật hay SĐT thô trong log/mã/tài liệu.

## 2. Yêu cầu chức năng
- **FR-001 (`T1401` — Bộ chia kênh & webhook đa tài khoản):** `channels/multi-channel.js` định tuyến `web:`, `oa:`, `fb:`, `zalo_personal:`, `fb_personal:` và fallback `zalo-bot`; `core/omnichannel-webhooks.js` xử lý `/webhook/messenger/:accountId` (`GET` challenge + `POST` chữ ký HMAC) và `/webhook/zalo-oa/:accountId` (`POST` MAC SHA256 / token), lọc `excludedUsers`, `isEcho` và lưu ảnh `MinIO`.
- **FR-002 (`T1402` — Cầu nối Nick cá nhân):** `core/personal-bridge-gateway.js` nhận inbound `/api/personal-bridge/inbound` xác thực Bearer + cung cấp `getDeliverer(platform, accountId)`; `services/personal-bridge/server.js` chạy tiến trình riêng lắng nghe HTTP, kiểm soát gõ 3–8 giây và dừng khi chủ nick gõ tay.
- **FR-003 (`T1403` — Giao diện Bàn Lễ Tân Đa Kênh):** `public/reception/index.html` + `public/reception/app.js` hiển thị 6 kênh, bộ lọc trạng thái/phiếu mở, khâu nối hồ sơ che SĐT, SSE thời gian thực, hỗ trợ nhúng `?embed=1` (ẩn topbar cho iframe `erp-xnk`) và `?demo=1` (`/demo-api/staff`).
- **FR-004 (`T1404` — Máy chủ Hợp nhất & Livesite):** `services/omnichannel/server.js` + `services/omnichannel/channels-setup.js` hợp nhất toàn bộ 6 kênh, `/ban-le-tan`, `/api/staff/*`, `/api/brain/ai-live-v1` (hỗ trợ cả `AI_LIVE_BRAIN_KEY` và `ZALO_BOT_NAO_KEY`), `/health`, `/metrics`, `digest`, `backup`; `services/webchat-demo/server.js` phục vụ `/ban-le-tan` Demo + `WEBCHAT_ALLOWED_ORIGINS`.
- **FR-005 (`T1405` — Nâng cấp Livesite & 4 Chốt Đèn Đỏ):** Nâng cấp `letan-web` kèm Docker named volume `/app/data` bền dữ liệu và bàn giao 4 Chốt Đèn Đỏ chờ duyệt.

## 3. Bốn Chốt Đèn Đỏ bàn giao CEO / QT
1. **Nhúng `<script>` Website thật:** Dán thẻ widget trỏ `uythacnhapkhau.com` + chốt `WEBCHAT_ALLOWED_ORIGINS`.
2. **Đấu `ai-live` thực tế:** Cài đặt `ZALO_BOT_NAO_URL` trỏ `/api/brain/ai-live-v1` và `ZALO_BOT_NAO_KEY` trên môi trường `ai-live`.
3. **Nhúng Bàn Lễ Tân vào `erp-xnk`:** Gắn iframe `/ban-le-tan?embed=1` (hoặc `/ban-le-tan?demo=1&embed=1`) vào phân hệ Lễ tân `erp-xnk`.
4. **Cắt chuyển kênh thật (Zalo Bot / Zalo OA / Fanpage Messenger / Nick chính chủ):** Điền token/secret thật và chuyển webhook/tên miền khi CEO + QT đồng thuận mở chính thức.
