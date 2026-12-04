# Spec 016: Vá trọn gói 5 Phiếu Lỗi QA & Bảo mật Mũ Trắng Đợt 1 (`oz-kiem-dinh`)

- **Nhánh:** `016-va-bao-mat-kiem-dinh-dot-1` (gốc `main` `b784aae`)
- **Ngày lập:** 2026-12-04
- **Nguồn kiểm định:** Thư `oz/oz-kiem-dinh` (`01a240fa-f378-7671-a0c2-733d168080c9`) và báo cáo `ozvietnam/oz-kiem-dinh:reports/2026-12-04-dot-1-qa-sec-xnk.md`.

## 1. Năm phiếu lỗi đã xác minh trên `main` (`b784aae`)

1. **`[P0] [QA-01]` Trang `/` trả JSON kỹ thuật thô (`version`, `staff`, `inboxPending`, `mcp.tools`) & không có WebChat cho trình duyệt (`core/webhook.js`, `services/omnichannel/server.js`):**
   - Yêu cầu: Khi trình duyệt truy cập `/` (`Accept: text/html`), `/webchat`, hoặc `/chat`, phục vụ giao diện Lễ tân WebChat sạch (`public/webchat/landing.html`). Khi client API gọi `GET /` (không đòi `text/html`), chỉ trả tối thiểu `{ ok, mode }` (`GET /health` giữ nguyên cho `HEALTHCHECK`).
2. **`[P0] [SEC-ZALO-01]` `DEMO_PANEL` mặc định BẬT (`'1'`) mở không xác thực `/demo-api/leads`, `/demo-api/staff/*` và `/api/brain/ai-live-v1` (`services/webchat-demo/server.js`, `services/webchat-demo/neural-wiring.js`):**
   - Yêu cầu: Đảo mặc định `DEMO_PANEL` thành `false` (`'0'`), không gán `data-demo="1"` lên giao diện production, khóa `/demo-api/*` (`404`) và tắt `allowDemoNoAuth` cho `/api/brain/ai-live-v1` (`503` khi thiếu `AI_LIVE_BRAIN_KEY` / `ZALO_BOT_NAO_KEY`).
3. **`[P1] [SEC-ZALO-02]` IDOR lịch sử chat + `identityStitch`, nghe lén SSE & vượt rate-limit theo `visitorId` (`core/webchat-gateway.js`, `public/webchat/widget.js`, `core/webchat-security.js`):**
   - Yêu cầu: Bắt buộc phiên HMAC (`POST /api/webchat/session`, `visitorToken` qua `x-visitor-token` / `token` / cookie `oz_wc_tok` `HttpOnly; SameSite=Lax`) ở chế độ mặc định production (`WEBCHAT_REQUIRE_TOKEN=1`); sinh `visitorId` bằng `crypto.getRandomValues`; giới hạn tần suất theo IP tin cậy; khóa CORS whitelist (`DEFAULT_WEBCHAT_ORIGINS`).
4. **`[P1] [SEC-ZALO-03]` Nguy cơ SSRF qua `photoUrl` & tin `x-forwarded-host` chưa kiểm proxy (`core/webchat-gateway.js`, `packs/hs/vision.js`, `core/webchat-security.js`):**
   - Yêu cầu: Chỉ chấp nhận media nội bộ hoặc URL `https://` hợp lệ không trỏ IP private/loopback/link-local/reserved (kèm kiểm DNS); chặn redirect ở `packs/hs/vision.js` (`redirect: 'error'`); dựng URL media từ `PUBLIC_BASE_URL` hoặc whitelist host (`resolveSafeMediaBaseOrigin`), không tin `x-forwarded-host` trần.
5. **`[P1] [SEC-ZALO-04]` Mở công khai `/metrics`, hổng bộ lọc PII/khóa ở `core/redact.js`, tin `userText` làm chứng cứ ở `core/quyen-agent-loop.js` & prompt injection ở `packs/hs/vision.js`:**
   - Yêu cầu: Khóa `/metrics` bằng `METRICS_TOKEN` Bearer hoặc loopback trực tiếp không qua proxy; bổ sung che email, CCCD/tờ khai 12 số, MST, STK và khóa `AIza...` / `sk-...` / `EAA...` / JWT `eyJ...` ở `core/redact.js` (tách `redactSecrets` cho `gateway/anonymizer.js` và `scripts/giam-sat/an-danh.js`); loại `userText` / tin khách khỏi `extraEvidence` của `verifyGroundedReply`; cách ly `caption` người dùng trong thẻ `<ghi_chu_khach_khong_tin_cay>` và chuyển `SYSTEM_PROMPT` sang `systemInstruction` trong `packs/hs/vision.js`.
