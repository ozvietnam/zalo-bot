# Feature Specification: Tổng đài Lễ tân Đa mặt trận (012)

**Feature Branch**: `012-le-tan-da-mat-tran`

**Created**: 2026-12-03

**Status**: In Progress (Hoàn tất đặc tả + hiện thực `T1201`, `T1202`; các việc `T1203`–`T1208` triển khai theo 3 giai đoạn)

**Input**: Ba quyết định chiến lược của CEO Anh Thắng ngày 03/12/2026 về định vị `zalo-bot` làm Tổng đài Lễ tân đa mặt trận của OZ Việt Nam.

---

## Ba quyết định chiến lược CEO (03/12/2026)

- **(A) Sứ mệnh & 4 mặt trận đầu ra**: `zalo-bot` là **Tổng đài Lễ tân đa mặt trận** của công ty trên 4 mặt trận:
  1. **Website Chatbot** (`channels/web-chat.js`) cho khách vãng lai truy cập web công ty.
  2. **Zalo Bot & Zalo OA** (`channels/zalo-bot.js`, `channels/zalo-oa.js`).
  3. **Nick Zalo chính chủ phân công riêng** (dịch vụ cầu nối tách rời, im 100% khi chủ nick gõ tay).
  4. **Nick Facebook chính chủ & Fanpage Messenger** (`channels/messenger.js` + dịch vụ cầu nối tách rời).
  Lộ trình thực thi chia 3 giai đoạn gồm 8 hạng mục (`T1201`–`T1208`).
- **(B) Bàn trực nhân viên**: Mở phân hệ **"Bàn Lễ Tân Đa Kênh"** ngay bên trong `erp-xnk`, đồng thời **giữ song song** cơ chế báo phiếu vào nhóm Zalo nhân viên (`STAFF_CHAT_ID`) để không đứt nhịp vận hành hiện tại.
- **(C) Ranh giới chốt đơn & thu tiền**:
  - **Gói cố định / khóa học / nạp điểm tra cứu**: được hiện thẻ xác nhận + mã **VietQR** thu tự động (bắt buộc `moneyCheck: true`, số tiền do code tra bảng giá / công cụ Cổng OZ).
  - **Lô hàng XNK ủy thác / vận chuyển lớn**: tạo **Đơn nháp trên `erp-xnk`** để nhân sự kinh doanh gọi chốt (tuân thủ luật 23/09: máy dọn đường, người gọi chốt).

---

## Lộ trình 3 giai đoạn (`T1201`–`T1208`)

1. **Giai đoạn 1 — Nền tảng gom tin, Kênh Web & Hồ sơ liên kênh**:
   - `T1201`: Bộ gom tin rời rạc 3–5 giây (`core/debounce.js`).
   - `T1202`: Kênh hộp chat Website cho khách vãng lai (`channels/web-chat.js`).
   - `T1203`: Khâu nối hồ sơ đa kênh theo số điện thoại & tóm tắt ký ức Tầng 2.
2. **Giai đoạn 2 — Nghiệp vụ CSKH 4 nấc & Kho ảnh bền vững**:
   - `T1204`: Gói CSKH 4 nấc nối cước `oz-freight-api` + tri thức `content-factory` (kèm ranh giới VietQR vs Đơn nháp `erp-xnk`).
   - `T1205`: Lưu ảnh bền vững vào **MinIO nội bộ** + phân loại 4 loại ảnh (Hàng hóa / Sàn TQ / Bill UNC / Khiếu nại).
3. **Giai đoạn 3 — Đa tài khoản, Cầu nối Nick chính chủ & Bàn Lễ Tân ERP**:
   - `T1206`: Bảng `channel_accounts` mã hóa AES-256 cho đa Fanpage/Zalo OA + nhân xưng riêng + danh sách loại trừ riêng tư.
   - `T1207`: Dịch vụ cầu nối tách rời cho Nick Zalo/FB chính chủ có độ trễ gõ tự nhiên 3–8 giây và chủ nick gõ tay là im 100%.
   - `T1208`: Đầu nối API cho phân hệ **"Bàn Lễ Tân Đa Kênh"** ngay trong `erp-xnk` (đồng bộ song song phiếu nhóm Zalo).

---

## Clarifications (Session 2026-12-03)

- **Q: Vì sao cần `T1201` (Debounce 3–5 giây) trước khi gọi `engine.process`?**
  - **A**: Khách hàng trên Website, Messenger và Zalo thường gõ ngắt thành 3–5 tin liên tiếp trong vài giây (vd: *"Cho em hỏi"* → *"máy bơm"* → *"2kW"* + ảnh tem). Gom tin theo `convId` bằng cửa sổ trượt 3,5 giây (tối đa 8 tin) giúp AI nhận đủ ngữ cảnh 1 lần, không trả lời cắt ngang từng mảnh và không tốn lượt Cổng dư. Các lệnh nhân viên (`/`), phím tắt 1 chữ số (`0`–`9` không kèm ảnh) và tin phản chiếu nhân viên gõ tay (`isEcho: true`) phải xả tin đang đợi rồi chạy ngay lập tức (`0 ms` trễ).
- **Q: Kênh WebChat `T1202` xử lý cô lập khách vãng lai và nhân viên gõ từ Bàn Lễ Tân thế nào?**
  - **A**: Mỗi khách vãng lai định danh bằng `visitorId` hợp lệ (`/^[A-Za-z0-9_-]{6,80}$/`) tạo `chatId = 'web:' + visitorId`, `userId = 'visitor:' + visitorId`, `chatType = 'PRIVATE'`. Nhờ vậy hai khách A/B cô lập tuyệt đối hàng đợi, bộ đệm và lịch sử. Khi nhân viên gõ trả lời từ Bàn Lễ Tân `erp-xnk` (`role: 'staff'`), kênh phát `Update` với `isEcho: true`, `event: 'message.echo'`, `chatType: 'PRIVATE'` khớp chuẩn `core/human-detector.js` để phòng tự chuyển `'human'` và bot im 100%.
- **Q: Vì sao tách ranh giới thu tiền VietQR và Đơn nháp `erp-xnk`?**
  - **A**: Theo luật 23/09 (`docs/ROADMAP.md`), lô hàng XNK ủy thác hay vận chuyển lớn có nhiều biến số cước, thuế và điều khoản hợp đồng cần nhân sự kinh doanh gọi chốt; bot chỉ tạo **Đơn nháp trên `erp-xnk`**. Chỉ các gói cố định / khóa học / nạp điểm tra cứu có đơn giá niêm yết cứng mới được xuất thẻ xác nhận + mã `VietQR` dưới bảo chứng `moneyCheck: true`.

---

## Bảng đối chiếu 9 điều Hiến pháp

| Điều | Nguyên tắc | Yêu cầu thực thi trong Spec 012 |
|---|---|---|
| **I. Một cửa gửi** (NON-NEGOTIABLE) | Mọi tin đi ra khách đều qua `gate.send()`. | `core/debounce.js` thuần gom đầu vào không gửi tin; `channels/web-chat.js` chỉ nhận lệnh từ `core/gate.js` qua `sendText`; cầu nối `T1207` và `Bàn Lễ Tân` `T1208` đều đi qua `gate.send()`. |
| **II. Người trước máy** (NON-NEGOTIABLE) | Phòng `human` thì bot im 100%. Khách im thì máy im. | `T1201` xả `isEcho: true` ở `0 ms` trễ; `T1202` gắn `detectsHumanReplies: true` và `isEcho: true` khi `role === 'staff'`; `T1207` cầu nối Nick chính chủ phát hiện chủ nick gõ tay là im 100%. Không có cron tự nhắn khách im. |
| **III. Số tiền do code tra** | Giá, cước, phí từ code/công cụ, `moneyCheck: true`. | Nấc cước `T1204` nối `oz-freight-api` và bảng giá cố định VietQR đều bật `moneyCheck: true`; lô XNK lớn chỉ tạo Đơn nháp trên `erp-xnk`, không tự bịa giá chốt. |
| **IV. Bằng chứng thắng lời khai** | Mọi lượt có audit; `npm test` chạy offline. | `mergeUpdates` giữ `mergedKeys` đánh dấu đủ bản ghi `inbox`; `channels/web-chat.js` không gọi mạng ngoài; mọi tính năng mới đi từ test đỏ trước. |
| **V. Tri thức một nhà** | Tri thức ở Cổng OZ MCP hoặc dữ liệu có chủ. | `T1204` kéo tri thức bài bản từ `content-factory` và cước từ `oz-freight-api`; lõi và kênh không nhúng tri thức bán hàng cứng. |
| **VI. Đơn giản, không phụ thuộc** | Node ≥ 22.13 thuần, mỗi tệp < 300 dòng, 0 package mới. | `core/debounce.js` (< 150 dòng) và `channels/web-chat.js` (< 200 dòng) dùng 100% Node chuẩn (`node:crypto`, `node:test`); `T1207` tách dịch vụ cầu nối riêng để không kéo thư viện trình duyệt nặng vào bot lõi. |
| **VII. Sai thì dừng** | Xác thực lỗi / trạng thái mơ hồ thì dừng an toàn. | `channels/web-chat.js` từ chối mọi `visitorId` sai định dạng và secret sai; `T1206` khóa danh sách loại trừ riêng tư; nếu không rõ echo là của bot hay người thì nhường phòng ngay. |
| **VIII. Trung thực với khách** | Xưng rõ trợ lý tự động OZ, không hứa hão. | Kế thừa `core/intents.js`; thẻ VietQR chỉ dùng cho gói cố định niêm yết; đơn XNK nói rõ nhân viên gọi chốt. |
| **IX. Bí mật không bao giờ lộ** | Không lộ token, IP nội bộ, SĐT thật trong log/tài liệu. | `T1201` không log `convId`/`chatId` đầy đủ; `T1206` mã hóa AES-256 khóa kênh; toàn bộ tài liệu dùng thuật ngữ "MinIO nội bộ" / "máy chủ nội bộ", tuyệt đối không ghi IP nội bộ hay SĐT thật. |

---

## User Scenarios & Testing

### User Story 1 — Gom tin rời rạc không cắt ngang khách (T1201, Priority: P1)

Là khách hàng nhắn nhiều tin ngắn liên tiếp trong vài giây, tôi muốn bot đợi 3,5 giây để gom trọn câu hỏi và toàn bộ ảnh của tôi thành một lượt tra cứu đầy đủ, nhưng khi tôi bấm phím tắt `0`–`9` hoặc nhân viên gõ lệnh `/...` thì phải phản hồi tức thì.

**Acceptance Scenarios**:
1. **Given** khách gửi liên tiếp 3 tin chữ trong vòng 3,5 giây, **When** bộ gom tin hoạt động, **Then** bộ đếm trượt đặt lại sau mỗi tin, chỉ xả 1 lượt gộp nối bằng `'\n'` kèm đủ `mergedKeys`.
2. **Given** khách đang có tin chờ trong bộ gom và bấm phím tắt `0` (không kèm ảnh) hoặc nhân viên gõ `/nhan P1` hoặc phát sinh sự kiện `isEcho: true`, **When** gọi `push()`, **Then** tin đang đợi được xả trước rồi tin tức thì chạy ngay ở `0 ms` trễ.
3. **Given** khách gửi 8 tin đạt trần `maxBatch`, **When** tin thứ 8 vào hàng đợi, **Then** bộ gom xả ngay không chờ hết 3,5 giây.

### User Story 2 — Tiếp nhận và trả lời khách vãng lai qua WebChat (T1202, Priority: P1)

Là khách vãng lai truy cập Website OZ, tôi muốn chat trực tiếp trên hộp chat web mà dữ liệu phiên của tôi tách biệt hoàn toàn với người khác, đồng thời khi nhân viên trực trên Bàn Lễ Tân `erp-xnk` nhảy vào gõ trả lời thì bot tự nhường phòng ngay.

**Acceptance Scenarios**:
1. **Given** hộp chat Web gửi payload hợp lệ với `visitorId` và header `x-webchat-secret` đúng, **When** gọi `verifyWebhook` và `parse`, **Then** xác thực qua thời gian hằng trả `true`, chuẩn hóa `chatId = 'web:' + visitorId`, `userId = 'visitor:' + visitorId`, `chatType = 'PRIVATE'`.
2. **Given** hai khách vãng lai A và B cùng nhắn, **When** bot gửi tin cho A qua `sendText`, **Then** chỉ bộ đệm `drainMessages('web:' + visitorIdA, afterSeq)` nhận được tin sạch đã gỡ thẻ định dạng; khách B không bao giờ thấy tin của A.
3. **Given** nhân viên trả lời từ Bàn Lễ Tân (`role: 'staff'`), **When** đi qua `parse` → `core/human-detector.js` → `core/engine.js`, **Then** `isEcho` là `true`, phòng chuyển `'human'` và bot im hoàn toàn (0 tin chen ngang).

### User Story 3 — Hồ sơ đa kênh, CSKH 4 nấc, Kho ảnh & Bàn Lễ Tân ERP (T1203–T1208, Priority: P2–P3)

Là quản lý và nhân viên kinh doanh OZ, tôi muốn khách nhắn trên Website/Zalo/Facebook khi để lại SĐT sẽ tự khâu nối hồ sơ chung, ảnh khách gửi lưu bền vào MinIO nội bộ, gói cố định xuất thẻ VietQR tự động còn lô XNK tạo Đơn nháp ngay trên Bàn Lễ Tân Đa Kênh của `erp-xnk` song song với phiếu nhóm Zalo.

**Acceptance Scenarios**:
1. **Given** khách nhắn từ WebChat rồi chuyển sang Zalo OA cùng SĐT (`T1203`), **When** khâu nối hồ sơ chạy, **Then** nhân viên thấy chung hồ sơ và bản tóm tắt ký ức Tầng 2.
2. **Given** khách hỏi khóa học cố định vs lô ủy thác 10 tấn (`T1204`, `T1208`), **When** gói xử lý, **Then** khóa học hiện thẻ xác nhận + mã `VietQR` có `moneyCheck: true`, còn lô 10 tấn tạo Đơn nháp trên `erp-xnk` để kinh doanh gọi chốt.
3. **Given** nick Zalo/Facebook chính chủ chạy qua cầu nối `T1207`, **When** chủ nick tự gõ tin trên điện thoại/máy tính, **Then** cầu nối nhận biết và giữ bot im 100%, không chen ngang.

---

## Functional Requirements

- **FR-001 (`T1201`)**: `core/debounce.js` MUST cung cấp `createDebouncer({ windowMs = 3500, maxBatch = 8, setTimer, clearTimer })` với `push(convId, update, onFlush)`, `flushAll()`, `pendingCount()`, `mergeUpdates(updates)`, và `isImmediateUpdate(update)`.
- **FR-002 (`T1201`)**: Bộ gom MUST xả tức thì (`0 ms`) sau khi xả tồn đọng của `convId` khi `windowMs <= 0`, tin bắt đầu bằng `/`, phím tắt 1 chữ số `0`–`9` trần không có ảnh, hoặc `update.isEcho === true`.
- **FR-003 (`T1201`)**: `mergeUpdates` MUST giữ `chatId`, `userId`, `userName`, `chatType`, `event` hợp lệ; gộp `text` và `caption` không rỗng bằng `'\n'`; giữ `photoUrl` đầu tiên, mảng `photoUrls` không trùng theo thứ tự gửi và `mergedKeys`.
- **FR-004 (`T1202`)**: `channels/web-chat.js` MUST tuân thủ `specs/001-nen-tang-chung/contracts/channel.md` với `name: 'web-chat'`, `maxText: 4000`, `capabilities: { detectsHumanReplies: true }`.
- **FR-005 (`T1202`)**: `channels/web-chat.js` MUST xác thực `x-webchat-secret` bằng `safeEqual` thời gian hằng, kiểm tra `visitorId` khớp `/^[A-Za-z0-9_-]{6,80}$/`, cô lập `chatId = 'web:' + visitorId`, `userId = 'visitor:' + visitorId`, `chatType = 'PRIVATE'`.
- **FR-006 (`T1202`)**: Khi `raw.role === 'staff'`, `channels/web-chat.js` MUST tạo `Update` với `isEcho: true`, `event: 'message.echo'`, `userId = raw.staffId || 'staff'` tương thích 100% với `core/human-detector.js`.
- **FR-007 (`T1202`)**: `sendText(chatId, text)` MUST làm sạch thẻ qua `balanceTags` + `plain`, lưu vào bộ đệm giới hạn `maxBufferPerChat` để đọc qua `drainMessages(chatId, afterSeq)`, chỉ gọi `onDeliver(entry)` khi có truyền callback, và tuyệt đối không gọi mạng ngoài mặc định.
- **FR-008 (`T1203`–`T1208`)**: Khâu nối hồ sơ theo SĐT + ký ức Tầng 2 (`T1203`), gói CSKH 4 nấc nối `oz-freight-api` + `content-factory` (`T1204`), lưu ảnh bền vào MinIO nội bộ (`T1205`), bảng `channel_accounts` mã hóa AES-256 (`T1206`), cầu nối nick chính chủ độc lập (`T1207`), và API Bàn Lễ Tân Đa Kênh trên `erp-xnk` song song phiếu Zalo (`T1208`).

---

## Key Entities

- **Debouncer & MergedUpdate (`T1201`)**: Bộ đếm trượt theo `convId` và bản tin đã gộp kèm `photoUrls`, `mergedKeys`.
- **WebChatChannel & BufferedEntry (`T1202`)**: Adapter kênh WebChat kèm hàng đệm `{ seq, chatId, text, at }` phân trang theo `afterSeq`.
- **LinkedIdentity & Tier2Memory (`T1203`)**: Ánh xạ SĐT khách hàng đa mặt trận với bản tóm tắt ký ức dài hạn.
- **MediaAsset (`T1205`)**: Ảnh lưu trên MinIO nội bộ được phân loại vào 4 nhóm (`Hàng hóa`, `Sàn TQ`, `Bill UNC`, `Khiếu nại`).
- **ChannelAccount (`T1206`)**: Bản ghi cấu hình từng Fanpage/Zalo OA/Web/Nick mã hóa khóa bằng AES-256, kèm nhân xưng và danh sách loại trừ riêng tư.

---

## Success Criteria

- **SC-001**: `core/debounce.js` (< 150 dòng) và `channels/web-chat.js` (< 200 dòng) đạt 0 runtime dependency mới, tuân thủ 100% Điều I và Điều VI.
- **SC-002**: 100% test đơn vị TDD đỏ-trước của `T1201` (≥ 10 ca) và `T1202` (≥ 10 ca) đạt xanh, bao gồm cô lập phiên 2 khách vãng lai WebChat và tích hợp `core/human-detector.js` + `core/engine.js`.
- **SC-003**: Toàn bộ 4 cổng kiểm tra máy (`npm test`, `npm run eval`, `node scripts/qa-that.mjs --mock`, `node scripts/kiem-wiki.mjs --nghiem`) đạt `EXIT=0`, hành vi đường chạy cũ (`OFF == main`) không đổi.
- **SC-004**: 0 địa chỉ IP nội bộ, 0 khóa bí mật, 0 SĐT thật xuất hiện trong mã nguồn, đặc tả hay wiki công khai.

---

## Assumptions & Không làm

- **Không nhúng Playwright/Puppeteer hay thư viện điều khiển trình duyệt vào lõi `zalo-bot`**: Nick chính chủ (`T1207`) chạy ở dịch vụ cầu nối tách rời để giữ lõi `zalo-bot` 0 dependency (Điều VI).
- **Không tự chốt đơn XNK lớn hay nhận tiền miệng ngoài `moneyCheck`**: Lô XNK lớn tạo Đơn nháp trên `erp-xnk` để kinh doanh gọi chốt; chỉ gói cố định / khóa học / nạp điểm dùng thẻ xác nhận + `VietQR`.
- **Không bỏ phiếu nhóm Zalo khi mở Bàn Lễ Tân ERP**: Hai kênh trực chạy song song trong giai đoạn chuyển tiếp.
- **Chưa đấu dây `core/debounce.js` và `channels/web-chat.js` vào `server.js` trong PR mở màn**: Hai mô-đun chạy độc lập, giữ nguyên 100% đường chạy hiện tại (`OFF == main`) để ghép nối an toàn ở các PR tiếp theo.
