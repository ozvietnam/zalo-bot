---
description: "Danh sách việc spec 012: 8 việc T1201–T1208 chia 3 giai đoạn cho Tổng đài Lễ tân Đa mặt trận"
---

# Tasks: Tổng đài Lễ tân Đa mặt trận (012)

> **Quy trình:** Theo `test-driven-development` (test đỏ → chạy thấy đỏ → code tối thiểu → chạy thấy xanh → verify bằng 4 cổng máy). Từng việc độc lập, không chạm tệp ngoài phạm vi, 0 dependency ngoài.

**Spec:** `specs/012-le-tan-da-mat-tran/spec.md` · **Plan:** `specs/012-le-tan-da-mat-tran/plan.md`

---

## Global Constraints

- Không thêm runtime dependency vào `package.json` (Điều VI).
- Mỗi tệp mã nguồn mới dưới 300 dòng (`core/debounce.js` < 150 dòng, `channels/web-chat.js` < 200 dòng).
- Mọi tin nhắn gửi ra khách đi qua duy nhất `core/gate.js` (Điều I, `test/core/one-gate.test.mjs:200`).
- Phòng ở trạng thái `human` thì bot im hoàn toàn (Điều II).
- Gói cố định / khóa học / nạp điểm dùng thẻ xác nhận + `VietQR` có `moneyCheck: true`; lô XNK lớn tạo Đơn nháp trên `erp-xnk`.
- Tuyệt đối không ghi IP nội bộ, khóa bí mật hay SĐT thật vào repo công khai (Điều IX).

---

## Traceability Matrix

| Hạng mục | Nội dung chính | Giai đoạn | Trạng thái |
|---|---|---|---|
| **T1201** | Bộ gom tin rời rạc 3–5 giây (`core/debounce.js`) | Giai đoạn 1 | `[x]` Hoàn tất |
| **T1202** | Kênh hộp chat Website cho khách vãng lai (`channels/web-chat.js`) | Giai đoạn 1 | `[x]` Hoàn tất |
| **T1203** | Khâu nối hồ sơ đa kênh theo SĐT & tóm tắt ký ức Tầng 2 | Giai đoạn 1 | `[x]` Hoàn tất (`PR #305`) |
| **T1204** | Gói CSKH 4 nấc nối cước `oz-freight-api` + `content-factory` + VietQR / Đơn nháp | Giai đoạn 2 | `[x]` Hoàn tất (`PR #306`) |
| **T1205** | Lưu ảnh bền vững vào MinIO nội bộ + phân loại 4 loại ảnh | Giai đoạn 2 | `[x]` Hoàn tất (`PR #304`) |
| **T1206** | Bảng `channel_accounts` mã hóa AES-256 đa Fanpage/Zalo OA + nhân xưng + loại trừ | Giai đoạn 3 | `[x]` Hoàn tất (`PR #307`) |
| **T1207** | Dịch vụ cầu nối tách rời Nick Zalo/FB chính chủ (trễ 3–8s, chủ gõ tay im 100%) | Giai đoạn 3 | `[x]` Hoàn tất (`PR #308`) |
| **T1208** | Đầu nối API cho phân hệ "Bàn Lễ Tân Đa Kênh" trên `erp-xnk` (song song phiếu Zalo) | Giai đoạn 3 | `[x]` Hoàn tất (`PR #309`) |
| **T1209** | Đầu nối HTTP/SSE WebChat, Widget nhúng Shadow DOM & Livesite thử nghiệm | Giai đoạn 3 | `[x]` Hoàn tất (`PR #311`) |
| **T1210** | Não Lễ Tân Đa Mặt Trận (`core/receptionist-brain.js`) & rút gọn hiển thị WebChat | Giai đoạn 3 | `[x]` Hoàn tất |

---

## Giai đoạn 1 — Nền tảng gom tin, Kênh Web & Hồ sơ liên kênh

### T1201 [x] Bộ gom tin rời rạc 3–5 giây (`core/debounce.js`)

Gom các tin nhắn rời rạc của cùng `convId` theo cửa sổ trượt mặc định `3500 ms` (tối đa `8` tin) trước khi đưa vào `engine.process`. Xả tức thì (`0 ms`) cho lệnh nhân viên `/`, phím tắt 1 chữ số `0`–`9` trần không ảnh, và sự kiện `isEcho === true`.

**Files:** Create `core/debounce.js` · Create `test/core/debounce.test.mjs`

**Interfaces:**
```js
export function isImmediateUpdate(update) -> boolean
export function mergeUpdates(updates) -> MergedUpdate | null
export function createDebouncer({ windowMs = 3500, maxBatch = 8, setTimer, clearTimer } = {}) -> {
  push(convId, update, onFlush),
  flushAll(),
  pendingCount() -> number
}
```

- [x] **Step 1 (Red):** Viết ≥ 10 ca test trong `test/core/debounce.test.mjs`, chạy thấy FAIL vì chưa có `core/debounce.js`.
- [x] **Step 2 (Green):** Hiện thực `core/debounce.js` (< 150 dòng, 0 dependency, không gọi gửi tin, không log mã phòng).
- [x] **Step 3 (Verify):** `node --test test/core/debounce.test.mjs` xanh 100%.

---

### T1202 [x] Kênh hộp chat Website cho khách vãng lai (`channels/web-chat.js`)

Hiện thực adapter kênh hộp chat Website tuân thủ `specs/001-nen-tang-chung/contracts/channel.md` (`name: 'web-chat'`, `maxText: 4000`, `capabilities: { detectsHumanReplies: true }`), xác thực `x-webchat-secret` bằng `safeEqual`, cô lập phiên khách vãng lai theo `visitorId`, hỗ trợ tin nhân viên Bàn Lễ Tân (`role: 'staff'` → `isEcho: true`) tương thích `core/human-detector.js`, và đệm tin ra phục vụ SSE/poll `drainMessages(chatId, afterSeq)`.

**Files:** Create `channels/web-chat.js` · Create `test/core/web-chat.test.mjs`

**Interfaces:**
```js
export const WEB_CHAT_MAX_TEXT = 4000;
export function parse(raw) -> Update | null
export function createChannel({ secret = '', maxBufferPerChat = 50, onDeliver = null } = {}) -> {
  name: 'web-chat',
  maxText: 4000,
  parse(raw),
  verifyWebhook(req) -> boolean,
  sendText(chatId, text) -> Promise<void>,
  drainMessages(chatId, afterSeq) -> Array<{ seq, chatId, text, at }>,
  typing(chatId) -> Promise<void>,
  getMe() -> Promise<{ id, name }>,
  capabilities: { detectsHumanReplies: true }
}
```

- [x] **Step 1 (Red):** Viết ≥ 10 ca test trong `test/core/web-chat.test.mjs` (gồm cô lập phiên A/B và tương thích `core/human-detector.js` + `core/engine.js`), chạy thấy FAIL.
- [x] **Step 2 (Green):** Hiện thực `channels/web-chat.js` (< 200 dòng, 0 gọi `.sendText(`, 0 gọi mạng ngoài khi thiếu `onDeliver`).
- [x] **Step 3 (Verify):** `node --test test/core/web-chat.test.mjs test/core/one-gate.test.mjs` xanh 100%.

---

### T1203 [x] Khâu nối hồ sơ đa kênh theo SĐT & tóm tắt ký ức Tầng 2

Khi khách trên WebChat, Messenger, Zalo OA hoặc Zalo Bot để lại số điện thoại hợp lệ, hệ thống khâu nối `convId` đa mặt trận vào chung một hồ sơ khách chuẩn và cập nhật bản tóm tắt ký ức Tầng 2 (nhu cầu hàng hóa, tuyến đi, nấc phễu, ghi chú kinh doanh) để nhân viên mở Bàn Lễ Tân hoặc bot ở kênh mới không hỏi lại từ đầu.

**Files:** `core/identity-stitch.js` (208 dòng) · `core/memory-summary.js` (149 dòng) · `test/core/identity-stitch.test.mjs` (14 test)

- [x] **Step 1:** Viết test đỏ kiểm tra khâu nối hai `convId` khác kênh cùng SĐT và giữ ranh giới che SĐT ở log (Điều IX).
- [x] **Step 2:** Hiện thực bảng ánh xạ & API tóm tắt ký ức Tầng 2 (< 300 dòng/tệp).
- [x] **Step 3:** Chạy `npm test` & `npm run eval` xanh 100%.

---

## Giai đoạn 2 — Nghiệp vụ CSKH 4 nấc & Kho ảnh bền vững

### T1204 [x] Gói CSKH 4 nấc nối cước `oz-freight-api` + `content-factory` & ranh giới thu tiền

Hoàn thiện gói `packs/cskh/` theo `specs/003-cskh-bon-nac/spec.md` kết nối đầu ra cước tạm tính từ `oz-freight-api`, tri thức hướng dẫn từ `content-factory`, bật `moneyCheck: true` cho mọi con số cước/phí/học phí. Tách rõ: gói cố định / khóa học / nạp điểm tra cứu trả thẻ xác nhận + mã `VietQR` thu tự động; lô hàng XNK ủy thác hoặc vận chuyển lớn sinh **Đơn nháp trên `erp-xnk`** (`POST /api/webhooks/zalo-bot-leads`) để nhân sự gọi chốt.

**Files:** `packs/cskh/data.js` (113 dòng) · `packs/cskh/router.js` (171 dòng) · `packs/cskh/order-handoff.js` (137 dòng) · `packs/cskh/index.js` (205 dòng) · `packs/cskh/fixtures/cskh-bon-nac.jsonl` (32 ca `E01`–`E32`) · `packs/cskh/test/cskh.test.mjs` (15 test) · `packs/cskh/test/cskh-eval.test.mjs` (32 test)

- [x] **Step 1:** Viết test đỏ kiểm tra 4 nấc, `moneyCheck: true`, thẻ `VietQR` gói cố định và tạo Đơn nháp `erp-xnk` cho lô lớn.
- [x] **Step 2:** Hiện thực gói + bộ kịch bản eval 32 hội thoại (`E01`–`E32`).
- [x] **Step 3:** Chạy `npm test`, `npm run eval` và `node scripts/qa-that.mjs --mock` xanh.

---

### T1205 [x] Lưu ảnh bền vững vào MinIO nội bộ & phân loại 4 loại ảnh

Tải và lưu bền vững ảnh do khách gửi trên các kênh (tránh link CDN Zalo/Meta hết hạn) vào **MinIO nội bộ**, đồng thời phân loại vào 4 nhóm nghiệp vụ: **(1) Hàng hóa**, **(2) Sàn TQ (1688/Taobao)**, **(3) Bill UNC / Chứng từ chuyển khoản**, **(4) Khiếu nại**.

**Files:** `core/media-minio.js` (194 dòng) · `test/core/media-minio.test.mjs` (15 test)

- [x] **Step 1:** Viết test đỏ mô phỏng lưu trữ MinIO (mock HTTP/S3 signature v4 bằng `node:crypto`), không lộ thông tin máy chủ nội bộ.
- [x] **Step 2:** Hiện thực lưu ảnh bất đồng bộ kèm phân loại 4 loại ảnh gắn vào hồ sơ & phiếu.
- [x] **Step 3:** Chạy test xanh 100%, không thêm dependency ngoài.

---

## Giai đoạn 3 — Đa tài khoản, Cầu nối Nick chính chủ & Bàn Lễ Tân ERP

### T1206 [x] Bảng `channel_accounts` mã hóa AES-256 đa Fanpage/Zalo OA + nhân xưng + loại trừ

Quản lý nhiều Fanpage Messenger, nhiều Zalo OA và các điểm WebChat trong cùng một tổng đài qua bảng `channel_accounts`: mã hóa token/secret bằng `AES-256-GCM` (`node:crypto`), cấu hình nhân xưng riêng từng mặt trận/tài khoản, và danh sách loại trừ riêng tư (người thân/nội bộ bot tuyệt đối không trả lời).

**Files:** `core/channel-accounts.js` (232 dòng) · `test/core/channel-accounts.test.mjs` (15 test)

- [x] **Step 1:** Viết test đỏ cho mã hóa/giải mã AES-256-GCM, chọn nhân xưng theo tài khoản và chặn theo danh sách loại trừ.
- [x] **Step 2:** Hiện thực kho cấu hình `channel_accounts` trong SQLite (< 250 dòng).
- [x] **Step 3:** Chạy test xanh và kiểm rà Điều IX (không lộ khóa giải mã).

---

### T1207 [x] Dịch vụ cầu nối tách rời cho Nick Zalo/Facebook chính chủ

Xây dịch vụ cầu nối chạy tách tiến trình với lõi `zalo-bot` để phục vụ Nick Zalo và Nick Facebook chính chủ được phân công riêng: áp dụng độ trễ mô phỏng gõ tự nhiên `3`–`8` giây, phát hiện chủ nick gõ tay trực tiếp là bot im 100% (Điều II), và đẩy mọi tin nhắn qua cùng `core/debounce.js` và `core/gate.js`.

**Files:** `services/personal-bridge/index.js` (225 dòng) · `test/core/personal-bridge-contract.test.mjs` (14 test)

- [x] **Step 1:** Viết test hợp đồng cầu nối: kiểm độ trễ 3–8 giây, khóa im 100% khi chủ nick gõ tay và danh sách loại trừ riêng tư.
- [x] **Step 2:** Hiện thực cầu nối tách rời giao tiếp qua HTTP/webhook chuẩn với lõi.
- [x] **Step 3:** Xác nhận `npm test` lõi vẫn 0 dependency ngoài.

---

### T1208 [x] Đầu nối API cho phân hệ "Bàn Lễ Tân Đa Kênh" ngay trong `erp-xnk`

Cung cấp bộ API đồng bộ hai chiều giữa lõi `zalo-bot` và phân hệ **"Bàn Lễ Tân Đa Kênh"** bên trong `erp-xnk` (hàng chờ hội thoại đa mặt trận, gõ trả lời trực tiếp phát sự kiện `isEcho: true`, nhận/trả phòng `/nhan`, `/tra-bot`, xem hồ sơ khâu nối SĐT và Đơn nháp), đồng thời giữ song song báo phiếu nhóm Zalo nhân viên (`STAFF_CHAT_ID`).

**Files:** `core/erp-reception.js` (246 dòng) · `core/store.js` (`listConvs` dòng 59) · `test/core/erp-reception.test.mjs` (13 test)

- [x] **Step 1:** Viết test đỏ xác thực API Bàn Lễ Tân, đồng bộ song song với phiếu nhóm Zalo và trạng thái `human`.
- [x] **Step 2:** Hiện thực đầu nối API bảo mật qua token nội bộ + `safeEqual`.
- [x] **Step 3:** Chạy toàn bộ 4 cổng kiểm tra máy xanh 100%.

---

### T1209 [x] Đầu nối HTTP/SSE WebChat, Widget nhúng Shadow DOM & Livesite thử nghiệm

Đầu nối WebChat (`GET/POST /api/webchat/messages`, `GET /api/webchat/stream`, `GET /api/webchat/media/:name`), widget nhúng 1 dòng cô lập CSS qua `ShadowRoot` (`public/webchat/widget.js`) hỗ trợ thẻ `VietQR`, badge Đơn nháp, đính kèm ảnh và chat song song nhân viên `T1208`, cùng máy chủ Livesite thử nghiệm `services/webchat-demo/server.js`.

**Files:** `core/webchat-gateway.js` (284 dòng) · `public/webchat/widget.js` (253 dòng) · `public/webchat/demo.html` (174 dòng) · `services/webchat-demo/server.js` (232 dòng) · `test/core/webchat-gateway.test.mjs` (7 test)

- [x] **Step 1 (Red):** Viết test đỏ kiểm phục vụ widget/demo, cô lập phiên A/B, debounce, VietQR/Đơn nháp/che SĐT, upload ảnh & SSE handoff.
- [x] **Step 2 (Green):** Hiện thực gateway, widget Shadow DOM, demo Livesite & chào Lễ tân WebChat trong `packs/cskh/`.
- [x] **Step 3 (Verify):** Chạy đủ 4 cổng kiểm tra máy xanh 100%.

---

### T1210 [x] Não Lễ Tân Đa Mặt Trận (`core/receptionist-brain.js`) & rút gọn hiển thị WebChat

Khắc phục lỗi hỏi câu hội thoại/phàn nàn lại bị đẩy vào tra mã HS: thêm lớp định tuyến ý định Gemini Flash + fallback thông minh phân tách `chat_le_tan` / `cskh_rule` / `handoff_staff` khỏi `hs_lookup` (`moneyCheck: true`), kèm `formatWebchatText` gỡ sạch tag `{b}`/`{orange}` và rút gọn khối `NEEDS_FACTS` trên WebChat.

**Files:** `core/receptionist-brain.js` (151 dòng) · `core/webchat-gateway.js` (288 dòng) · `packs/cskh/index.js` (220 dòng) · `services/webchat-demo/server.js` (257 dòng) · `public/webchat/demo.html` (174 dòng) · `test/core/receptionist-brain.test.mjs` (7 test)

- [x] **Step 1 (Red):** Viết test đỏ tái hiện lỗi `"tra hs code but chi"` → `"em trả lời dài dòng quá"`, các câu tư vấn chung & kiểm soát `moneyCheck` / che SĐT.
- [x] **Step 2 (Green):** Hiện thực `core/receptionist-brain.js` và nối qua `beforeEngine` + `brainDecisions` giữ nguyên 100% đường chạy Zalo cũ.
- [x] **Step 3 (Verify):** Chạy đủ 4 cổng kiểm tra máy xanh 100%.
