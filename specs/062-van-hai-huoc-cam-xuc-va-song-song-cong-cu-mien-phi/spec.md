# Spec 062 — Van Hài Hước Theo Cảm Xúc (`Affect-Gated Wit`), Phản Xạ `< 5 ms` & Song Song Hóa Công Cụ Miễn Phí (Issue #376 — Chặng 1)

## Bối cảnh & Mục tiêu
Là **Chặng 1 / 3** hiện thực hóa GitHub Issue `#376` (*Bộ Não & Phản Xạ 3 Tầng `Reflex – Talker – Reasoner` cho Bé Quyên trên Chat & AI Live*):
1. Dựng **Van hài hước theo cảm xúc (`Affect-Gated Wit` — `core/quyen-wit.js`)** và **Kho câu duyên & kỷ niệm nghề (`QUYEN_WIT_BANK`)** có chống lặp `10` lượt: tắt cứng hài hước (`witLevel = 0`) khi khách đang gấp/kẹt cảng/khiếu nại, độ tin cậy mã HS thấp (`bacDaChungMinh < 8`), có phần chưa kiểm chứng (`boChuaKiem`), xin gặp người (`chuyenNguoi`), hoặc chạm rủi ro pháp lý/SHTT nghiêm trọng; chỉ bật `witLevel = 1` khi bối cảnh an toàn và tự nhiên.
2. Dựng hàm phản xạ tức thì **`buildReflexFrame`** (`0-LLM`, `< 5 ms`) phát hiện cảm xúc (`urgent`, `frustrated`, `curious`, `casual`), khóa `xưng hô` nhất quán, và chọn `loiMoDau` (`8..15` chữ) + khóa `mauCacheAmThanh` sẵn sàng cho `ai-live-v2` ở Chặng 2.
3. Nâng cấp **`core/quyen-agent-loop.js`** (thông qua `core/quyen-parallel-tools.js` giữ trần `<= 268` dòng) từ vòng `for` tuần tự sang chạy **song song `Promise.all`** toàn bộ công cụ `mien_phi` hợp lệ trong cùng một `fnCalls`, vẫn chặn trước `cam` / `tinh_diem` (`needs_paid_confirm`) / `forbidTraThue` và khử trùng lặp in-flight theo `tenantKey`, kèm cờ `speculativeFreeTools` đón đầu an toàn công cụ miễn phí.

## Yêu cầu bắt buộc
- **0 thư viện ngoài (`0-dependency`)**, **Điều I** (không gửi tin ngoài `core/gate.js`), **Điều III/VIII/IX** (câu trong `QUYEN_WIT_BANK` không chứa chữ số/`%`/tiền tệ/số hiệu VB/từ cấm).
- Giữ nguyên trần số dòng cứng (`core/quyen-agent-loop.js <= 268`, `core/receptionist-brain.js <= 258`, `services/webchat-demo/neural-wiring.js === 199`).
