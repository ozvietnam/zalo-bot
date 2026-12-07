# Spec 064 — Động Cơ Đồ Thị Hội Thoại 7 Nút `OZ StateGraph` (`0-dep`), Đầu Nối `ChatGraphAdapter` & Tech Radar (Issue #376 — Chặng 3)

## Bối cảnh & Mục tiêu
Là **Chặng 3 / 3** hiện thực hóa GitHub Issue `#376` theo báo cáo kiến trúc `oz-deep-research#44`:
1. Dựng **`OZ StateGraph` 7 nút (`N1..N7`, `core/oz-state-graph.js`, `0-dependency`)**:
   - `N1`: Nạp `Checkpoint` phiên từ `store.sessions` (tuân thủ `khachApi` không chặn nếu bật) & che PII hai chiều trước mọi bước gọi công cụ/AI.
   - `N2`: Định tuyến `0-LLM` — **`N2b`** gộp thẳng câu trả lời bổ sung của khách vào `facts[factKey]` khi phiên đang `INTERRUPTED`, **`N2c`** đọc thẳng `resolvedHs8` cho câu hỏi nối tiếp (`Form E`, `ACFTA`, `VAT`, `MFN`).
   - `N3` & `N4`: Nhận kết quả phân loại & `nextAction.questions` (chênh thuế `tacDongThue` / `mfnSpread`), hỏi đúng `1` câu ngắn và đóng băng `INTERRUPTED`; khóa cứng trần **`MAX_CLARIFY_TURNS = 2`** (hết 2 vòng vẫn thiếu dữ kiện -> cấm hỏi vòng 3, chuyển **`HANDOFF`** tới `/ban-le-tan` kèm khoảng thuế tham khảo an toàn).
   - `N5`: Quạt song song 1 nhịp **`Promise.all`** (Thuế + Thủ tục/KTCL + SHTT + Cước TQ→VN).
   - `N6` & `N7`: Cổng kiểm chứng pháp lý `0-token` (`verifyGroundedReply`, `boSungTrichDanXnk`) & lưu `Checkpoint` sạch về phiên.
2. Dựng đầu nối rút-cắm duy nhất **`ChatGraphAdapter` (`core/chat-graph-adapter.js`, `0-dep`)** hỗ trợ `OZ_CHAT_GRAPH_BACKEND=oz-native|langgraph-js` và **chặn cứng `Mastra` (`OZ_TECH_RADAR_FORBIDDEN_BACKEND`)**.
3. Cập nhật **`docs/tech-radar.json`** (đóng dấu chu kỳ `30` ngày) và chạy `radar-check.mjs`.
