# Implementation Plan: Tổng đài Lễ tân Đa mặt trận (012)

**Branch**: `012-le-tan-da-mat-tran` | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

**Input**: Đặc tả [spec.md](./spec.md) đúc kết 3 quyết định CEO ngày 03/12/2026.

---

## Summary

Nâng cấp `zalo-bot` từ bot tra cứu đơn lẻ thành **Tổng đài Lễ tân đa mặt trận** phục vụ 4 mặt trận đầu ra (Website Chatbot, Zalo Bot & Zalo OA, Nick Zalo chính chủ phân công riêng, Nick Facebook chính chủ & Fanpage Messenger), nối trực tiếp với phân hệ **"Bàn Lễ Tân Đa Kênh" trên `erp-xnk`** (chạy song song báo phiếu nhóm Zalo) và phân tách ranh giới doanh thu: thẻ xác nhận + **VietQR** cho gói cố định/khóa học/nạp điểm vs **Đơn nháp trên `erp-xnk`** cho lô XNK lớn.

Toàn bộ triển khai đi theo 3 giai đoạn (`T1201`–`T1208`). PR mở màn hiện thực hóa ngay 2 mô-đun nền tảng độc lập theo TDD đỏ-trước:
1. **`T1201` (`core/debounce.js`)**: Bộ gom tin rời rạc 3–5 giây theo `convId`, xả tức thì `0 ms` cho lệnh `/`, phím tắt `0`–`9` trần không ảnh và tin echo `isEcho === true`.
2. **`T1202` (`channels/web-chat.js`)**: Adapter kênh WebChat chuẩn `specs/001-nen-tang-chung/contracts/channel.md` với cô lập phiên khách vãng lai (`web:<visitorId>`), xác thực `x-webchat-secret` thời gian hằng và nhận diện nhân viên gõ từ Bàn Lễ Tân (`role: 'staff'` → `isEcho: true`).

Cả hai mô-đun đứng độc lập, chưa đổi đường chạy cũ (`OFF == main`).

---

## Technical Context

**Language/Version**: JavaScript (ESM), Node.js ≥ 22.13

**Primary Dependencies**: 0 runtime dependency ngoài; chỉ dùng thư viện chuẩn Node.js (`node:crypto`, `node:test`, `node:assert`, `node:sqlite`) và tiện ích định dạng sẵn có `packs/hs/style.js`.

**Storage**:
- Hiện tại (`T1201`–`T1202`): `core/debounce.js` giữ hàng đệm tạm trong RAM trước khi vào `inbox`/`engine`; `channels/web-chat.js` giữ bộ đệm tin ra trong RAM giới hạn `maxBufferPerChat` để hộp chat Web đọc qua SSE/poll.
- Giai đoạn 1–3 (`T1203`–`T1208`): mở rộng SQLite `bot.db` cho ánh xạ SĐT đa kênh, ký ức Tầng 2, bảng `channel_accounts` mã hóa AES-256, và đẩy tệp ảnh sang **MinIO nội bộ** + đồng bộ đơn nháp sang **kho `erp-xnk` nội bộ**.

**Constraints**:
- Tuân thủ 9 điều Hiến pháp (`.specify/memory/constitution.md`).
- 0 dependency mới trong `package.json`.
- Mỗi tệp mới < 300 dòng (`core/debounce.js` < 150 dòng, `channels/web-chat.js` < 200 dòng).
- Tuyệt đối không có lời gọi `.sendText(` ngoài `core/gate.js` (`test/core/one-gate.test.mjs:200`).
- Repo công khai: cấm chứa IP nội bộ, khóa bí mật, SĐT thật.

---

## Constitution Check

*Kiểm tra tuân thủ 9 nguyên tắc Hiến pháp trước và sau thiết kế chi tiết.*

| Điều | Đánh giá kiến trúc & Ràng buộc triển khai | Trạng thái |
|---|---|---|
| **I. Một cửa gửi** (NON-NEGOTIABLE) | `core/debounce.js` chỉ gom tin đầu vào trước `engine.process`, không chạm `gate` hay `channel`. `channels/web-chat.js` chỉ cài đặt hàm `sendText(chatId, text)` theo contract để `core/gate.js:88` gọi qua một cửa duy nhất; tuyệt đối không tự gọi `.sendText(`. | ✅ ĐẠT |
| **II. Người trước máy** (NON-NEGOTIABLE) | Tin echo nhân viên (`isEcho === true`), lệnh `/` và phím tắt `0`–`9` đều xả hàng đợi rồi chạy ở `0 ms`. `channels/web-chat.js` khai báo `detectsHumanReplies: true` và phát `isEcho: true`, `chatType: 'PRIVATE'` khi `role === 'staff'`, tương thích 100% `core/human-detector.js`. Cầu nối `T1207` im 100% khi chủ nick gõ tay. | ✅ ĐẠT |
| **III. Số tiền do code tra** | Báo giá cước (`T1204` nối `oz-freight-api`) và thẻ VietQR gói cố định bắt buộc `moneyCheck: true` với mọi con số có mặt trong `evidence`. Lô XNK lớn tạo Đơn nháp trên `erp-xnk` để kinh doanh báo giá chốt. | ✅ ĐẠT |
| **IV. Bằng chứng thắng lời khai** | `mergeUpdates` giữ đủ `mergedKeys` cho tầng gọi đánh dấu `inbox.done`; toàn bộ bài kiểm thử `T1201` (≥ 10 ca) và `T1202` (≥ 10 ca) chạy offline, không gọi mạng ngoài. | ✅ ĐẠT |
| **V. Tri thức một nhà** | Cả `debounce.js` và `web-chat.js` không chứa tri thức nghiệp vụ. Gói CSKH `T1204` đọc cước từ `oz-freight-api` và tri thức bài từ `content-factory`. | ✅ ĐẠT |
| **VI. Đơn giản, không phụ thuộc** | 0 package mới. `core/debounce.js` (143 dòng < 150) và `channels/web-chat.js` (129 dòng < 200) thuộc đúng vị trí trong lõi và kênh. Cầu nối `T1207` tách dịch vụ riêng tránh kéo trình duyệt vào lõi. | ✅ ĐẠT |
| **VII. Sai thì dừng** | Từ chối `visitorId` sai chuẩn (`/^[A-Za-z0-9_-]{6,80}$/`) và webhook sai `x-webchat-secret`; mảng rỗng ở `mergeUpdates` trả `null`; trạng thái echo mơ hồ mặc định nhường người. | ✅ ĐẠT |
| **VIII. Trung thực với khách** | Không hứa ngoài khả năng công cụ; thẻ VietQR chỉ áp dụng gói cố định niêm yết, đơn lớn ghi rõ chờ nhân viên liên hệ. | ✅ ĐẠT |
| **IX. Bí mật không bao giờ lộ** | `debounce.js` không log `convId`/`chatId`; `web-chat.js` dùng `timingSafeEqual` và không lộ `secret`. `T1206` mã hóa AES-256 khóa kênh; tài liệu chỉ ghi "MinIO nội bộ" / "máy chủ nội bộ". | ✅ ĐẠT |

---

## Kiến trúc tổng thể 4 mặt trận & Lộ trình 3 giai đoạn

```mermaid
flowchart TD
    subgraph Channels["4 Mặt trận đầu ra"]
        WEB["1. Website Chatbot<br/>channels/web-chat.js (T1202)"]
        ZALO["2. Zalo Bot & Zalo OA<br/>channels/zalo-bot.js, zalo-oa.js"]
        NICK["3. Nick Zalo/FB chính chủ<br/>Cầu nối tách rời (T1207)"]
        FB["4. Fanpage Messenger<br/>channels/messenger.js"]
    end

    subgraph Core["Lõi Tổng đài Lễ tân (zalo-bot)"]
        DEB["core/debounce.js (T1201)<br/>Gom 3-5s | Xả 0ms cho /, 0-9, echo"]
        ENG["core/engine.js + human-detector.js<br/>Khâu nối SĐT & ký ức Tầng 2 (T1203)"]
        PACKS["Gói nghiệp vụ: hs + cskh 4 nấc (T1204)"]
        GATE["core/gate.js (Điều I - Một cửa gửi)"]
    end

    subgraph Ecosystem["Hệ sinh thái nội bộ OZ"]
        MINIO["MinIO nội bộ (T1205)<br/>4 loại ảnh: Hàng/Sàn TQ/Bill/Khiếu nại"]
        FREIGHT["oz-freight-api & content-factory (T1204)"]
        ERP["erp-xnk: Bàn Lễ Tân Đa Kênh (T1208)<br/>+ Đơn nháp lô lớn | Song song phiếu Zalo"]
        VIETQR["Thẻ xác nhận + VietQR<br/>Gói cố định / Khóa học / Nạp điểm"]
    end

    WEB & ZALO & NICK & FB --> DEB
    DEB --> ENG
    ENG --> PACKS
    PACKS <--> FREIGHT
    ENG <--> MINIO
    PACKS --> VIETQR
    PACKS --> ERP
    ENG <--> ERP
    PACKS --> GATE
    GATE --> WEB & ZALO & NICK & FB
```

---

## Project Structure & Planned Files (Giải trình vị trí theo Điều VI)

```text
specs/012-le-tan-da-mat-tran/
├── spec.md                       # Đặc tả 3 quyết định CEO & yêu cầu 3 giai đoạn
├── plan.md                       # Kế hoạch kiến trúc & Constitution Check (tệp này)
└── tasks.md                      # 8 việc T1201–T1208 chia 3 giai đoạn

core/
├── debounce.js                   # [ĐÃ LÀM - T1201] Thuộc LÕI điều phối đầu vào trước engine.process (< 150 dòng)
├── identity-stitch.js            # [ĐÃ LÀM - T1203] Thuộc LÕI quản lý khách & ký ức đa mặt trận theo SĐT (208 dòng)
├── memory-summary.js             # [ĐÃ LÀM - T1203] Thuộc LÕI tóm tắt ký ức Tầng 2 dùng chung mọi gói (149 dòng)
├── media-minio.js                # [ĐÃ LÀM - T1205] Thuộc LÕI lưu ảnh bền vào MinIO nội bộ & gắn nhãn 4 loại ảnh (194 dòng)
├── channel-accounts.js           # [ĐÃ LÀM - T1206] Thuộc LÕI đa tài khoản mã hóa AES-256 + nhân xưng + loại trừ (232 dòng)
├── erp-reception.js              # [ĐÃ LÀM - T1208] Thuộc LÕI cầu API đồng bộ Bàn Lễ Tân Đa Kênh trên erp-xnk (246 dòng)
├── webchat-gateway.js            # [ĐÃ LÀM - T1209/T1210] Thuộc LÕI HTTP/SSE WebChat, lưu ảnh & lọc thẻ hiển thị (288 dòng)
└── receptionist-brain.js         # [ĐÃ LÀM - T1210] Thuộc LÕI Não Lễ Tân phân tách ý định & rút gọn WebChat (151 dòng)

channels/
└── web-chat.js                   # [ĐÃ LÀM - T1202] Thuộc KÊNH theo contracts/channel.md cho Website (129 dòng)

packs/cskh/                       # [ĐÃ LÀM - T1204/T1209/T1210] Thuộc GÓI nghiệp vụ: data/router/order-handoff/index (220 dòng,
                                  # hỗ trợ brainDecisions, chào Lễ tân WebChat, 32 ca eval E01-E32, thẻ VietQR & Đơn nháp erp-xnk)

public/webchat/                   # [ĐÃ LÀM - T1209/T1210] Widget Shadow DOM (253 dòng) + Livesite (demo.html 174 dòng)

services/
├── personal-bridge/              # [ĐÃ LÀM - T1207] Dịch vụ cầu nối TÁCH RỜI (index.js 225 dòng) cho Nick Zalo/FB chính chủ
└── webchat-demo/                 # [ĐÃ LÀM - T1209/T1210] Máy chủ Livesite thử nghiệm WebChat + Bàn Lễ Tân (server.js 257 dòng)

test/core/
├── debounce.test.mjs             # [ĐÃ LÀM - T1201] Bộ test TDD đỏ-trước cho core/debounce.js
├── web-chat.test.mjs             # [ĐÃ LÀM - T1202] Bộ test TDD đỏ-trước cho channels/web-chat.js
├── webchat-gateway.test.mjs      # [ĐÃ LÀM - T1209] Bộ test HTTP/SSE, VietQR, ảnh, handoff & Điều I/VI/IX
└── receptionist-brain.test.mjs   # [ĐÃ LÀM - T1210] Bộ test Não Lễ Tân, ngắn gọn WebChat & Điều III/IX
```

**Vì sao đặt vào các chỗ trên (Điều VI)?**
- `core/debounce.js` là bước tiền xử lý đầu vào thuần túy của mọi kênh trước `engine.process`, không chứa tri thức gói và không giữ trạng thái nghiệp vụ kênh → đặt tại `core/`.
- `channels/web-chat.js` là bộ chuyển đổi I/O giữa hộp chat Website và định dạng `Update`/`sendText` chuẩn của hệ thống → đặt tại `channels/` đúng theo `contracts/channel.md`.
- `T1203`, `T1205`, `T1206`, `T1208` dùng chung xuyên kênh/xuyên gói → đặt tại `core/`; nghiệp vụ phễu 4 nấc + báo giá + VietQR thuộc gói → đặt tại `packs/cskh/`; cầu nối nick cá nhân tách dịch vụ riêng để bảo vệ nguyên tắc 0 dependency cho lõi.
