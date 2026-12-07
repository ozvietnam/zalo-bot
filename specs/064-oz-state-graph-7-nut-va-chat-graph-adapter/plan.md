# Plan Spec 064

## Lý do thêm tệp ngoài cấu trúc gốc
- `core/oz-state-graph.js` (`<= 255` dòng): đóng gói động cơ đồ thị trạng thái 7 nút `N1..N7` (`0-dep`, `Interrupt/Resume`, trần `MAX_CLARIFY_TURNS = 2`, quạt `Promise.all` ở `N5`, kiểm chứng `N6`, lưu `Checkpoint` ở `N7`), giữ `services/webchat-demo/neural-wiring.js` nguyên `199` dòng và mọi tệp dưới trần `300` dòng (Điều VI).
- `core/chat-graph-adapter.js` (`<= 115` dòng): chuẩn hóa đầu nối `ChatGraphAdapter` (`OZ_CHAT_GRAPH_BACKEND`) và chặn cứng `Mastra` theo sổ `daBo` (`docs/tech-radar.json`).
- `test/core/oz-state-graph-064.test.mjs` (`< 290` dòng): bộ TDD cho hội thoại 3 vòng (`INTERRUPTED` → `COMPLETED` → fast-path `N2c`), trần `MAX_CLARIFY_TURNS = 2` (`HANDOFF`), che PII, chặn `Mastra`, và kiểm trần dòng.

## Constitution Check
- **Điều I (Một cửa gửi):** Đạt — 0 gọi `.sendText`/`.sendVoice` ở mọi tệp mới/sửa.
- **Điều II (Người trước máy):** Đạt — trả `status: 'HANDOFF'` và móc `onHandoffLead` khi vượt trần 2 vòng hỏi.
- **Điều III & VIII (Số tiền do code tra & Trung thực):** Đạt — kiểm chứng toàn bộ đầu ra `N6` qua `verifyGroundedReply` và che mã tham chiếu khi thiếu dữ kiện.
- **Điều VI (Đơn giản, 0-dep, <300 dòng):** Đạt — `0-dependency`, `core/oz-state-graph.js <= 255`, `core/chat-graph-adapter.js <= 115`, giữ `services/webchat-demo/neural-wiring.js === 199` dòng.
- **Điều IX (Bí mật không bao giờ lộ):** Đạt — che SĐT/PII/bí mật trước mọi bước AI/MCP & lọc khóa `__proto__`/`constructor`/`prototype`.

## Danh sách tệp sửa
- `core/oz-state-graph.js` (mới, `<= 255` dòng)
- `core/chat-graph-adapter.js` (mới, `<= 115` dòng)
- `core/ai-live-v2-helper.js` (`<= 195` dòng — gắn tùy chọn `OZ_CHAT_GRAPH_ENABLED`)
- `docs/tech-radar.json`
- `test/core/oz-state-graph-064.test.mjs` (mới)
- `docs/ROADMAP.md`, `docs/wiki/{nao-ai,tien-do,an-toan,log}.md`
