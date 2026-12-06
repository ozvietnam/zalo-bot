# Kiến trúc

> Cập nhật: 2026-12-06 · commit: f62bada
> Cập nhật: 2026-12-05 · commit: b56ea5c
> Cập nhật: 2026-12-05 · commit: 65beb7f
> Cập nhật: 2026-12-05 · commit: 85d0d89
> Cập nhật: 2026-12-05 · commit: 8b9d62b
> Cập nhật: 2026-12-04 · commit: b784aae
> Cập nhật: 2026-12-04 · commit: 19882be
> Cập nhật: 2026-12-04 · commit: e80ab2f

Từ 07/11/2026 (T016) repo chỉ có **một lớp chạy thật**: lõi `core/` đã được nối vào `server.js`.
Thư mục `lib/` đã bị xoá hẳn, nên không còn "đường cũ" nào chạy song song.

## Bản đồ thư mục

| Thư mục / tệp | Vai trò |
|---|---|
| `server.js` | Điểm vào của tiến trình: chỉ nối dây (config → store → kênh → cửa → engine → HTTP), không gửi tin (`server.js:1-2`) |
| `core/` | Lõi spec 001: engine (một lượt), cửa gửi, store SQLite, registry chọn gói, client MCP, cấu hình |
| `channels/` | Adapter kênh Zalo Bot Platform (gửi/nhận, định dạng rich text) + chế độ polling |
| `packs/` | Gói nghiệp vụ: `packs/hs/` (tra cứu hải quan), `packs/cskh/` (CSKH 4 nấc & Lễ tân Web) |
| `scripts/` | Công cụ vận hành: giám sát (`scripts/giam-sat.mjs`), đặt/kiểm webhook, kiểm wiki, 9 tín hiệu (`scripts/giam-sat/tinh-hieu.js`) |
| `eval/` | Bộ chạy phát lại kịch bản, không cần mạng |
| `test/` | Test `node:test` của lõi (`test/core/`) + bộ test cũ (`test/test.mjs`) |
| `specs/`, `docs/` | Đặc tả spec-kit, hiến pháp, sổ nhật ký công việc |

## Các lớp

1. **Kênh** (`channels/zalo-bot.js`) — biết Zalo, không biết nghiệp vụ. Có hai lớp: `createChannel` theo contract lõi (`channels/zalo-bot.js:13`) và `createZaloClient` cho chế độ polling (`channels/zalo-bot.js:78`, dùng ở `channels/zalo-polling.js:10`).
2. **Lõi** (`core/`) — không biết gói làm gì. `createEngine` xử lý một lượt khách (`core/engine.js:38`); `createGate` là cửa gửi (`core/gate.js:15`); hàm quyết định thuần nằm riêng ở `core/gate-decide.js:81`; `openStore` mở SQLite (`core/store.js:9`); `createRegistry` nạp và chọn gói (`core/registry.js:34`).
3. **Gói** (`packs/`) — biết nghiệp vụ, không gửi tin. Gói khai báo ở `packs/hs/index.js:21`, trả về `replies` / `jobs` theo hợp đồng `core/types.js:54` (kèm `handoff`, `labels`, `interests`), không tự gọi kênh.
4. **Cổng OZ (MCP)** (`core/mcp.js`) — client JSON-RPC 2.0 qua Streamable HTTP (hỗ trợ cả `2025-06-18` mặc định và `2026-07-28` Stateless Core + Tasks + Elicitation schema phẳng); `callTool` ở `core/mcp.js:146`.
5. **Não AI** (`packs/hs/brain.js`, `packs/hs/editor.js`, `packs/hs/llm2.js`) — hiểu câu hỏi, biên tập kết quả, có khoá dự phòng.

## Một đường xử lý

```
Zalo ──webhook──► server.js:91 ─┐
                                  ├──► core/engine.js ─► registry.pick ─► pack.handle
Zalo ──polling──► channels/zalo-polling.js:34 ─┘        │                       │
                                                      │              replies/jobs ┤
                                                      ▼                       ▼
                                               core/store.js (SQLite)   core/gate.js:88
                                                      ▲                       │
                                                      └──── jobs/outbox ◄── sweep ◄──┘
```

- `server.js` chỉ nối dây: `loadConfig` (`server.js:36`), `openStore` (`server.js:44`), `createChannel` (`server.js:46`), `createMcpClient` (`server.js:47`), `createGate` (`server.js:69`), `createRegistry` (`server.js:80`), `createEngine` (`server.js:85`). Gói được nạp theo đường dẫn tương đối tới **tệp mã nguồn** (`server.js:80`), nên việc nạp gói không phụ thuộc thư mục làm việc.
- `core/engine.js` xử lý một lượt: ghi `inbox` rồi claim nguyên tử (`core/engine.js:121-124`), chọn gói (`core/engine.js:223`), chạy gói (`core/engine.js:231`), rồi gửi từng câu qua cửa (`core/engine.js:238`, lời gọi cửa ở `core/engine.js:87`).
- Chỉ một tệp được gọi `channel.sendText`: `core/gate.js:88`. Điều này bị khoá bằng test `test/core/one-gate.test.mjs:200`.
- Việc nền chạy ở `core/jobs.js:152`; kết quả quay lại cửa ở `core/jobs.js:205`.
- Tin hoãn hoặc gửi lỗi được quét lại ở `core/gate.js:198`; tin dở dang lúc khởi động lại được bàn giao ở `core/gate.js:220` (gọi từ `server.js:87`).

## Bảng "sự vật → tệp"

| Sự vật | Tệp chính |
|---|---|
| Điểm vào, nối dây | `server.js` |
| Tiếp nhận tin ở chế độ polling | `channels/zalo-polling.js` |
| Một lượt khách (lõi) | `core/engine.js`, `core/engine-ctx.js` |
| Việc nền bền (lõi) | `core/jobs.js` |
| Cửa gửi (quyết định + thi hành) | `core/gate.js`, `core/gate-decide.js` |
| Lưu trữ SQLite | `core/store.js`, `core/store/schema.js` |
| Chọn gói | `core/registry.js` |
| Cấu hình đọc từ môi trường | `core/config.js` |
| Đầu nối xuất khẩu đa khách thuê, `Singleflight` + `FORCE RLS` & chọn công cụ động | `core/export-tenant-adapter.js`, `core/cache-singleflight.js` |
| Kênh Zalo | `channels/zalo-bot.js` |
| Client MCP Cổng OZ | `core/mcp.js` |
| Gói hải quan | `packs/hs/index.js`, `packs/hs/packages.js` |
| Sổ ghi lượt "trượt từ vựng" | `packs/hs/miss-log.js` |
| Não AI | `packs/hs/brain.js`, `packs/hs/editor.js`, `packs/hs/llm2.js` |
| Giám sát | `scripts/giam-sat.mjs`, `scripts/giam-sat/tinh-hieu.js` |
| Sổ radar công nghệ VIP (chu kỳ 14 ngày) | `docs/tech-radar.json` |
| Bộ gom tin rời rạc 3–5 giây (T1201) | `core/debounce.js` |
| Kênh hộp chat Website khách vãng lai (T1202) | `channels/web-chat.js` |
| Khâu nối hồ sơ đa kênh & tóm tắt ký ức Tầng 2 (T1203) | `core/identity-stitch.js`, `core/memory-summary.js` |
| Gói CSKH 4 nấc & Đơn nháp `erp-xnk` (T1204) | `packs/cskh/index.js`, `packs/cskh/router.js`, `packs/cskh/order-handoff.js` |
| Kho ảnh MinIO nội bộ & phân loại 4 loại ảnh (T1205) | `core/media-minio.js` |
| Kho đa tài khoản `AES-256-GCM` & loại trừ (T1206) | `core/channel-accounts.js` |
| Cầu nối tách rời Nick Zalo/FB chính chủ (T1207) | `services/personal-bridge/index.js` |
| Đầu nối API Bàn Lễ Tân Đa Kênh trên `erp-xnk` (T1208) | `core/erp-reception.js`, `core/store.js` |
| Đầu nối HTTP/SSE Chatbot Website (T1209) | `core/webchat-gateway.js` |
| Widget nhúng Shadow DOM & Livesite thử nghiệm (T1209) | `public/webchat/widget.js`, `public/webchat/demo.html`, `services/webchat-demo/server.js` |
| Não Lễ Tân Đa Mặt Trận & rút gọn WebChat (T1210) | `core/receptionist-brain.js` |
| Vòng lặp `32` công cụ Spec 009 + 022 & kiểm chứng chống bịa (`T1301` + `Spec 022`) | `core/quyen-tool-policy.js`, `core/quyen-agent-loop.js` |
| Nhân cách Bé Quyên & Kho tri thức `FTS5` 21 thẻ (T1302 + Spec 017 + Spec 021 + Spec 023) | `core/quyen-persona.js`, `core/knowledge-hub.js`, `core/knowledge/oz-tri-thuc-co-so.json` |
| Cầu nối `ai-live-v1` & Adapter cước OZ Rates (T1303) | `core/ai-live-bridge.js`, `core/freight-neural-adapter.js` |
| Đồng bộ ngữ cảnh thần kinh 3 tầng liên gói (T1304/T1305) | `core/neural-context.js`, `packs/cskh/neural-hook.js`, `services/webchat-demo/neural-wiring.js` |
| Bộ chia kênh đầu ra 6 mặt trận qua `deliver` (T1401) | `channels/multi-channel.js:27`, `channels/web-chat.js:1`, `channels/zalo-oa.js:171`, `channels/messenger.js:142`, `channels/zalo-bot.js:13` |
| Webhook đa tài khoản Messenger & Zalo OA (T1401) | `core/omnichannel-webhooks.js:61` |
| Cầu nối Nick Zalo & FB chính chủ tách tiến trình (T1402) | `core/personal-bridge-gateway.js:49`, `services/personal-bridge/server.js:1` |
| Giao diện Bàn Lễ Tân Đa Kênh `/ban-le-tan` (T1403) | `public/reception/index.html:1`, `public/reception/app.js:1` |
| Máy chủ Hub Đa Mặt Trận hợp nhất & Livesite nâng cấp (T1404) | `services/omnichannel/channels-setup.js:31`, `services/omnichannel/server.js:36`, `services/webchat-demo/server.js:44` |
| Chuẩn hóa Luồng Lễ tân — Hải quan & Cổng duyệt câu hỏi (Spec 015) | `packs/hs/ho-so-thuoc-tinh.js:23`, `packs/hs/cong-duyet-cau-hoi.js:52`, `packs/hs/packages.js:38`, `packs/hs/flow-turn.js:65`, `packs/hs/render.js:451`, `core/receptionist-brain.js:39` |
| Hạt nhân bảo mật WebChat, SSRF, `/metrics` & trang Lễ tân sạch (Spec 016–019) | `core/webchat-security.js:1`, `core/ssrf-guard.js:1`, `core/media-minio.js:111`, `core/webchat-gateway.js:38`, `core/identity-stitch.js:81`, `core/webhook.js:70`, `public/webchat/landing.html:1`, `core/redact.js:121`, `core/handoff-dong.js:28`, `packs/hs/vision.js:73`, `packs/cskh/router.js:39` |

Liên quan: [Luồng tin nhắn](luong-tin-nhan.md), [Dữ liệu](du-lieu.md).
