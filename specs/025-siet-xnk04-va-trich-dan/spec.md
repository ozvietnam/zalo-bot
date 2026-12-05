# Spec 025 — Khóa chặn lặp mã từ chối `XNK-04` (`forbidTraThue`) & giữ đủ trích dẫn pháp lý (`XNK-10`/`VAT 8%`)

## Bối cảnh
Trong lần kiểm sống sau Spec 024 (`37ceb52`), `nghiem-thu-cong-that.mjs` đạt `5/5`, nhưng `probe-live-023.mjs` ghi nhận 2 điểm cần gia cố trên đường Gemini:
1. **`XNK-04` lặp `9019.10.10`:** Dù thẻ `thiet-bi-tham-my-rf-ems-byt` đã ghi rõ hướng từ chối, luật `(1)` ở `core/quyen-agent-loop.js` và `repairHint` vẫn thúc Gemini gọi `tra_thue({ maHs: "90191010" })`, khiến `9019.10.10` lọt vào `evHs` và bị lặp lại trong tin trả lời.
2. **Rút ngắn làm rơi trích dẫn văn bản (`XNK-10`, `VAT 8%`):** Prompt `chat_le_tan` ở `core/receptionist-brain.js:117` giới hạn `<= 60 từ` và chưa yêu cầu giữ số hiệu văn bản pháp luật từ Ghi chú tri thức (`12/2019/TT-BCT`, `33/2023/TT-BTC`, `174/2025/NĐ-CP`).

## Yêu cầu
- Khi Ghi chú tri thức chứa chỉ dẫn `KHÔNG gọi tra_thue`, vòng lặp agent (`core/quyen-agent-loop.js`) ưu tiên tuân thủ quy tắc từ chối trong Ghi chú tri thức, chặn lời gọi `tra_thue` trên mã khách tự nêu không nằm trong Ghi chú tri thức (cách tiếp cận theo dữ liệu, không nhúng mã HS cứng vào lõi — Điều V), và `repairHint` không gợi ý gọi `tra_thue` cho mã đó.
- `core/receptionist-brain.js` cho phép `2–4 câu (≤ 85 từ)` ở `chat_le_tan`, yêu cầu giữ đủ số hiệu NĐ/TT/NQ/Luật từ Ghi chú tri thức và không lặp mã sai khi từ chối.
