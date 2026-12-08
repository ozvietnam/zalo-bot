# Dữ liệu

> Cập nhật: 2026-12-09 · nhánh: 065-tri-nho-dai-han-2-nam-va-lien-mach-phien
> Cập nhật: 2026-11-07 · commit: 0842386

Nơi bot giữ dữ liệu: SQLite là nơi duy nhất. Từ 07/11/2026 (T016) bot chạy thẳng vào lõi `core/`,
thư mục `lib/` đã bị xoá, nên không còn đường nào giữ dữ liệu trong RAM.

## Lược đồ SQLite

Lược đồ phiên bản `1` nằm trong `core/store/schema.js:7`, tạo bằng `migrate` khi mở store (`core/store.js:9`). Có **11 bảng**:

| Bảng | Ý nghĩa | Cột chính | Dòng |
|---|---|---|---|
| `meta` | Khoá–giá trị cấu hình, gồm `schema_version` | key, value | `core/store/schema.js:10` |
| `inbox` | Tin vào, chống xử lý trùng | update_key (khóa chính), chat_id, user_id, raw, status, received_at, claimed_at, done_at, error | `core/store/schema.js:11` |
| `chats` | Thông tin phòng/nhóm; `state` cấp phòng (chặn cả nhóm, hoặc chat 1-1) | chat_id (khóa chính), kind, title, state, state_by, state_at, state_reason, last_inbound_at, last_outbound_at | `core/store/schema.js:14` |
| `convs` | Cuộc trò chuyện theo người; `state` theo người (`bot`/`human`/`blocked`) | conv_id (khóa chính), chat_id, user_id, display_name, state, state_by, state_at, state_reason, last_inbound_at, last_outbound_at | `core/store/schema.js:17` |
| `sessions` | Phiên làm việc của người dùng | key (khóa chính), data (JSON), updated_at | `core/store/schema.js:20` |
| `outbox` | Hàng đợi tin đi | id, idem_key (duy nhất), conv_id, chat_id, turn_id, kind, text, decision, reason, status, not_before, parts_sent, attempts, next_retry_at, created_at, sent_at, ctx | `core/store/schema.js:22` |
| `jobs` | Việc nền đang chờ kết quả | id, conv_id, chat_id, session_key, pack, ma_luot, result_tool, context, status, attempts, next_poll_at, expires_at, created_at, done_at | `core/store/schema.js:27` |
| `tickets` | Phiếu chuyển nhân viên | id, conv_id, chat_id, reason, status, claimed_by, opened_at, claimed_at, closed_at, last_forward_at | `core/store/schema.js:32` |
| `audit` | Bằng chứng từng lượt | id, at, turn_id, conv_id (nullable), chat_id, type, data | `core/store/schema.js:35` |
| `messages` | Lịch sử hội thoại | id, conv_id, chat_id, turn_id, speaker, speaker_id, text, outbox_id, at | `core/store/schema.js:38` |
| `customers` | Hồ sơ khách | conv_id (khóa chính), chat_id, display_name, phone, labels, interests, first_seen_at, last_seen_at, turns, note | `core/store/schema.js:41` |

Cột `conv_id` có mặt ở `outbox`, `jobs`, `tickets`, `messages` (đều `NOT NULL`) và ở `audit`
(để trống được). Bảng `customers` đổi khoá chính từ `chat_id` sang `conv_id` nhưng vẫn giữ cột
`chat_id` (`core/store/schema.js:42`).

Có 15 chỉ mục, trong đó chỉ mục duy nhất `ux_tickets_open` bảo đảm mỗi cuộc trò chuyện (conv)
chỉ có một phiếu đang mở (`core/store/schema.js:53`). Năm chỉ mục mới theo `conv_id`:
`ix_convs_chat` (`core/store/schema.js:46`), `ix_outbox_conv` (`core/store/schema.js:48`),
`ix_jobs_conv` (`core/store/schema.js:51`), `ix_audit_conv` (`core/store/schema.js:56`),
`ix_messages_conv` (`core/store/schema.js:58`).

## Phiên (session)

- Phiên lưu trong bảng `sessions`, đọc và ghi qua `sessionApi` (`core/engine-ctx.js:50`). Khoá phiên là `convId` —
  `chatId` với khách lẻ, `chatId:userId` trong nhóm (`core/engine.js:102`, `core/conv.js:10`).
  Thời hạn mặc định 2 giờ (`core/config.js:60`, có thể nâng qua `SESSION_TTL_MS` — bản chạy thật đặt `24` giờ), được gia hạn mỗi lượt (`core/engine-ctx.js:56`).
- Phiên nằm trong SQLite nên **không mất** khi khởi động lại; đây là khác biệt so với đường cũ (RAM) đã bị xoá.

## Trí nhớ dài hạn >= 2 năm & khôi phục phiên (Spec 065 + Spec 066)

- Tệp `core/long-term-memory.js:45` (`248` dòng `< 300`, dùng `node:sqlite` WAL) mở DB riêng (`long-term-memory.db` / `webchat-ltm.db`) tách khỏi `sessions` ngắn hạn, với hai bảng `customer_long_memory` và `conv_memory_map`.
- **Liên mạch phiên (`CONTINUITY_WINDOW_MS = 24 * 3600_000`, `core/long-term-memory.js:11`):** khi `sessions` hết hạn TTL hoặc trống sau khởi động lại, `prepareTurn` (`core/long-term-memory.js:159`) tự khôi phục `open_state_json` (gồm trạng thái tra HS đang hỏi dở) nếu chưa quá `24` giờ, và luôn hồi sinh `xungHoKhach`, `episodicSummary`, `last` (`tenHang` / `maHs`) nếu quá `24` giờ.
- **Lưu trữ `>= 2` năm (`LONG_TERM_RETENTION_MS = 730 * 86_400_000`, `core/long-term-memory.js:10`):** `finishTurn` (`core/long-term-memory.js:197`) và `recordTurnSummary` (`core/long-term-memory.js:232`) chạy trên **mọi kênh** (WebChat, Zalo Bot/OA, Messenger, Personal Bridge, AI Live v1/v2), hợp nhất tri thức theo SĐT đã xác thực (hoặc nội bộ `zalo_personal`) với hạn dùng tối thiểu `730` ngày, đồng bộ 2 chiều với `oz-khach-api` (`core/khach-api-adapter.js:174`, `snapshotTimeoutMs = 250` ms) và trích xuất nhu cầu sạch (`core/memory-summary.js:1`, `150` dòng).
- **Xóa BVDLCN toàn diện:** `eraseConv` (`core/long-term-memory.js:242`), `hasNewerErase` dùng `audit.lastEraseAt` không giới hạn `20` dòng nhóm (`core/store/records.js:14`), `/xoa-du-lieu` (`core/handoff-hoso.js:66`) và webhook `/api/webhooks/khach-outbox` (`core/khach-api-adapter.js:206`, nối qua `core/webhook.js:70`) xóa đồng thời `messages`, `customers`, `sessions` (`convId`, `graph:*`, `ailive:*`), `longTermMemory` (kể cả phần chia sẻ theo `khachId`), `identityStitch`, `attributionStore` (`services/webchat-demo/neural-wiring.js:81`) và RAM `khachRoomState`/`triageByConv`.

## Outbox (hàng đợi tin đi)

- Mỗi tin chuẩn bị gửi ghi một dòng outbox. `idem_key` là UNIQUE, nên gửi trùng sẽ bị chặn và báo lỗi `DUPLICATE_IDEM` (`core/store/queue.js:53`).
- Bốn quyết định của cửa được đổi thành trạng thái dòng: `send` → `queued`, `drop` → `dropped`, `defer` → `deferred`, `reject` → `rejected` (`core/gate.js:13`).
- Tin dài được chia nhiều phần (`core/gate.js:74`); số phần đã gửi lưu ở `parts_sent` (`core/gate.js:75`) và cập nhật sau mỗi phần (`core/gate.js:81`). Nhờ vậy tiến trình chết giữa chừng không gửi lại phần đã bay.
- Gửi lỗi thì tăng `attempts` và hẹn lại bằng `next_retry_at` (`core/gate.js:88`); hết số lần thì báo cảnh báo.
- Cột `ctx` lưu bối cảnh để chạy lại quyết định khi quét tin hoãn (`core/gate.js:139`).
- Lúc khởi động lại, tin còn `queued` được chuyển sang trạng thái để bộ quét gửi tiếp (`core/gate.js:198`).

## Việc nền (jobs)

- Mỗi việc nền có `ma_luot` (mã lượt phía Cổng OZ) và `result_tool` (tên công cụ để hỏi kết quả).
- Ràng buộc UNIQUE trên `(pack, ma_luot)` nên không ghi trùng việc (`core/store/schema.js:31`).
- Bộ quét hỏi theo nhịp 6 giây rồi 12, 24, 48, tối đa 60 giây (`core/jobs.js:17`, `core/jobs.js:18`, `core/jobs.js:22`);
  việc quá 30 phút thì hết hạn (`core/jobs.js:19`).
- Việc đang hỏi Cổng được đánh dấu `polling`; tiến trình chết lúc đó thì lần khởi động sau đưa về `waiting`
  để hỏi lại (`core/jobs.js:117`, gọi từ `server.js:78`).

## Nơi lưu dữ liệu

- Thư mục dữ liệu lấy từ biến môi trường `DATA_DIR`, mặc định `./data` (`core/config.js:55`).
- Tên tệp db là `bot.db`, ghép từ `DATA_DIR` (`scripts/giam-sat.mjs:19`).
- Trong Docker, `DATA_DIR=/app/data` và `/app/data` là một volume (`Dockerfile:6`, `Dockerfile:8`).
- Sổ ghi lượt "trượt từ vựng" là tệp JSONL theo ngày trong thư mục riêng, không lưu mã phòng hay người dùng
  (`packs/hs/miss-log.js:4`, ghi dòng ở `packs/hs/miss-log.js:29`).

Liên quan: [Kiến trúc](kien-truc.md), [Luồng tin nhắn](luong-tin-nhan.md).
