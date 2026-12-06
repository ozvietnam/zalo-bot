# Spec 052: Vá tái kiểm V21 XNK (`ZALO-R21-01..03`) & khóa ReDoS CI (`PR #357`)

- **Nhánh:** `052-va-tai-kiem-v21-xnk-redos` (nền `7eb08a8`, đã gộp `PR #357`).
- **Mục tiêu:**
  1. `ZALO-R21-01` (`XNK-03`): Bắt đúng sạc dự phòng `8507.60.90` đi container `20GP`/`40HC` có khoảng cách ký tự tới `160` ký tự về nhánh `legal`, tránh rơi nhầm sang CSKH báo cước vỏ cont khô.
  2. `ZALO-R21-02`: Bảo toàn tất định các trích dẫn văn bản còn hiệu lực và từ khóa XNK bắt buộc từ thẻ tri thức đã khớp khi Gemini trả lời ngắn qua `hs_agent` (`quyen-agent-loop.js`) hoặc `chat_le_tan` (`receptionist-brain.js`), đồng thời kiểm chứng lại qua `verifyGroundedReply` và không lặp lại văn bản hết hiệu lực (`113/2017/NĐ-CP`, `219/2013/TT-BTC`, `09/2026/NQ-CP`, `46/2026/NĐ-CP`).
  3. `ZALO-R21-03`: Đưa thẻ SHTT (`shtt-oem-xu-phat`, `shtt-va-cbpg`) lên đầu khi gặp truy vấn hàng giả/nhái (`túi Gucci giả`) cả khi có kèm cụm `"lưu ý rủi ro gì"`, và để `offlineFallback` (`brainNoKey`) từ chối SHTT trực tiếp mà không chặn oan `"hàng gia dụng giá rẻ"`.
