# Đặc tả Spec 020: Ổn định Agent Lễ Tân cho câu XNK sai chính tả / không dấu (`ZALO-R4-05`)

- **Nguồn:** Kiểm thử sống hậu triển khai `livesite-letan-web:15a99b3` sau PR `#324` (`typo_may_rua_mat` đạt `1/3`, rơi về fallback ở `2/3` lượt còn lại kèm nhiễu `49070060` / `84798950`).
- **Mục tiêu:** Đạt `3/3` câu trả lời có căn cứ sạch cho `typo_may_rua_mat` trên môi trường thật mà **không vi phạm Hiến pháp Điều V** (tuyệt đối không nhúng bảng mã HS hay thuế suất vào mã nguồn hoặc prompt).

## Yêu cầu chức năng & an toàn
1. **Ưu tiên mô hình dự phòng hợp lý (`core/quyen-agent-loop.js`, `services/webchat-demo/neural-wiring.js`):** Khi `gemini-3.5-flash-lite` quá tải (`503`/transient), chuyển sang `gemini-3.5-flash` (nhanh, chuẩn tiếng Việt & gọi công cụ tốt) trước `gemini-flash-lite-latest`.
2. **Ngăn lặp `tim_ma_hs` & cảnh báo từ khóa không dấu (`core/quyen-agent-loop.js`):**
   - Cảnh báo khi mô hình truyền cụm từ nhiều chữ không dấu cho `tim_ma_hs`.
   - Giới hạn gọi `tim_ma_hs` tối đa 2 lần trong một lượt (`activeDecls` ẩn `tim_ma_hs` ở các vòng sau để buộc mô hình chuyển sang `tra_thue` / `tra_cay_hs` / `tra_thu_tuc_nhap_khau` hoặc trả lời/hỏi lại ngắn gọn).
   - Cho phép 1 lượt tổng hợp **không kèm công cụ** ở vòng cuối nếu đã có dấu vết tra cứu (`traces.length > 0`) để không bỏ phí kết quả vừa tra thành lỗi `max-rounds`.
   - Tự sửa `[Tự sửa]` chỉ rõ nguyên nhân `hs:` / `pct:` / `money:` để mô hình gọi `tra_thue` hoặc bỏ số chưa kiểm chứng.
3. **Làm sạch bộ chọn `pickTimRow` & fallback (`core/quyen-tool-policy.js`):**
   - Bổ sung từ nhiễu pháp lý/giao dịch (`giay`, `phep`, `quyen`, `lo`, `bo`, `phan`, `dien`, `cam`, `tay`, …) vào `GENERIC_Q_TOK`.
   - Bỏ qua dòng `"Loại khác"` chung chung và yêu cầu `score >= 2` (với truy vấn từ 2 từ khóa thực chất trở lên) khi chọn `pickTimRow`, chặn triệt để mã lạc nhóm như `49070060`, `84798950`, `90101000`, `85044020`.
   - `buildSafeFallbackFromTraces` chỉ ghép `knowledgeNotes` khớp từ 2 từ khóa trùng trở lên (hoặc `1` nếu truy vấn ngắn `<= 1` từ) và cắt gọn ở ranh giới từ/câu (không cắt giữa số như `"từ 0"`).
