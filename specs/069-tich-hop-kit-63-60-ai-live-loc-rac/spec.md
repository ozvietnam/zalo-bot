# Spec 069: Tích hợp Kit #63 (Tối ưu `ai-live-v2` < 8s & Streamer an toàn) và Kit #60 (Lọc rác vi mô tầng 1 + Giờ Yên IANA DST)

## Bối cảnh
- Nhận bàn giao 2 bộ Kit đã kiểm định từ `oz-deep-research` (`PR #69 @ c6bc9eb` & `PR #71 @ 9329358`) và `oz-tech-radar`:
  1. `ai-live-v2` trên đường câu hỏi có văn bản pháp lý (`12/2019/TT-BCT`, `46/2026/NĐ-CP`, `KTCL`, `chú giải`) đang bị 3 nút thắt: cổng `chatGraph` tại `core/ai-live-v2-helper.js:141` bị điều kiện `!geminiKey && !opts?.duPhong` khóa chết vĩnh viễn trên cụm chạy thật; trần `4` khe tại `:148` thiếu `tra_hieu_luc_van_ban` và `hoi_phap_luat`; `core/quyen-parallel-tools.js` mới đón đầu `maHs` mà chưa tiền nạp song song số hiệu văn bản/pháp lý tại `t = 0`.
  2. Lớp trí nhớ `core/long-term-memory.js` chưa gọt rác vi mô (`SPAM_DO_GIA`, `comment-marker`, `is_echo` tự động, `[nhãn dán]`, câu đệm `<= 3` chữ `alo`/`ok`/`cảm ơn shop`) trước khi lưu SQLite WAL 730 ngày & đồng bộ `oz-khach-api` (`PR #18`), đồng thời `core/time.js` chưa có hàm kiểm Giờ Yên IANA tự động xử lý DST (`America/Los_Angeles`, `Europe/Berlin`).

## Yêu cầu chức năng
1. **Mở khóa `chatGraph` cho tra HS đơn & nâng trần `4 -> 6` khe pháp lý (`Kit #63`):**
   - `selectLiveToolBudget` trả `useChatGraph = true` cho tra HS đơn (`!needsLegalBudget && !hasImage && hopDong === 'ai-live-v2'`) không phụ thuộc `!geminiKey && !opts?.duPhong` (giữ `OZ_CHAT_GRAPH_ENABLED` mặc định OFF ở prod).
   - Khi có số hiệu văn bản hoặc tín hiệu pháp lý/đa ý định, tự nâng `maxToolsPerTurn` từ `4` lên `6` với `stickyToolNames = ['tra_hieu_luc_van_ban', 'hoi_phap_luat', 'tra_thu_tuc_nhap_khau', 'tra_thue', 'tim_ma_hs']`; câu tra HS/thuế ngắn giữ `<= 4` công cụ.
2. **Tiền nạp đón đầu song song HS + Văn bản quy phạm tại `t = 0` (`AbortSignal.timeout(4500)`):**
   - `extractSpeculativeTargets` & `prewarmSpeculativeFreeTools` (`core/quyen-parallel-tools.js`) khởi chạy song song `tra_thue`, `tra_thu_tuc_nhap_khau`, `tra_chu_giai`, `tra_hieu_luc_van_ban`, `hoi_phap_luat` với giới hạn `4500 ms` (`Promise.all`), bỏ qua cache khi lỗi/timeout, giữ nguyên chặn khi `forbidTraThue` không có văn bản đi kèm.
3. **Streamer câu NDJSON an toàn (`createSafeSentenceStreamer`) & `ai-live-bridge.js`:**
   - Phát `delta` theo ranh giới câu tiếng Việt (bảo vệ `8413.70.90`, `Tp.HCM`, `NĐ-CP`, `Đ. 124`, tách sau `"ạ."`), giữ vùng đệm `holdbackChars >= 24` (nâng `>= 96` khi thấy tiền tố nhạy cảm chưa đóng như `-----BEGIN`, `Bearer`, SĐT dở, địa chỉ mạng nội bộ) để không cắt đôi bí mật/PII giữa 2 chunk, và bảo toàn `"đã hết hiệu lực"` / `"đang tạm ngưng hiệu lực"` trong `maxWords = 45`.
4. **Ưu tiên `MCP 2026-07-28` Stateless kèm fallback tự động về `2025-06-18`:**
   - Truyền `protocolVersion: env.OZ_MCP_PROTOCOL || MCP_PROTOCOL_2026` trong `services/omnichannel/server.js` & `services/webchat-demo/server.js` (giữ mặc định `MCP_PROTOCOL_2025` trong `core/mcp.js` cho tương thích ngược unit test cũ).
5. **Lọc rác vi mô tầng 1 trước `core/long-term-memory.js` & Giờ Yên IANA DST (`Kit #60`):**
   - `filterMicroConversationNoise` gọt rác vi mô mà bảo toàn `100%` từ khóa XNK ngắn (`van bi`, `đá`, `ống`, `bơm`, `24V`, `8481.80`) và không bỏ qua trạng thái `human` (`trangThaiPhong: 'HUMAN'`).
   - `isWithinIanaQuietHours` & `isQuietHours(d, start, end, timeZone)` xử lý chuẩn DST qua `Intl.DateTimeFormat` (`hourCycle: 'h23'`).
