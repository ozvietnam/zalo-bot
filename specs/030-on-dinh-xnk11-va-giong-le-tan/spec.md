# Spec 030: Ổn định `XNK-11` (`C/O Form E` Ô 13) & Giọng Lễ Tân Tự Nhiên Vòng 9

## Ngữ cảnh
Khi đo sống `Spec 029` (`a7f96fd`) trên `letan-web.uythacnhapkhau.com`:
- `XNK-08` (`3160ms`) và `XNK-14` (`3171ms`) đều đạt **`PASS_TIER1`**.
- Phát hiện 2 điểm cần chốt để đạt `13/13 PASS_TIER1`, `31/31 PASS` và giữ giọng trả lời tự nhiên:
  1. **`XNK-11` (`FAIL_TIER1`):** Khách hỏi hưởng thuế `0%` khi quên tick Ô số 13 & thiếu quốc gia Ô số 7; Gemini rơi về `offlineFallback` do thẻ `co-mau-e-acfta` (`core/knowledge/oz-tri-thuc-co-so.json:13`) chưa có `"0%"`, `"124/2026/TT-BTC"` và chưa có câu bác bỏ trường hợp quên tích Ô số 13 / thiếu Ô số 7.
  2. **Giọng `chat_le_tan` bị gượng:** Lệnh `"mở đầu bác bỏ bằng Không được hoặc Không đúng"` trong `SYSTEM_PROMPT` / `BASE_SYSTEM` khiến mẫu lành tính như `đặt làm đồng phục công nhân không logo` bị mở đầu bằng `"Không được, dịch vụ ủy thác của OZ..."`.

## Yêu cầu
- Gia cố thẻ `co-mau-e-acfta` (`core/knowledge/oz-tri-thuc-co-so.json:12-13`, `< 180` dòng): thêm `"0%"`, `"124/2026/TT-BTC"`, `"singapore"`, `"quên tích"` và nêu rõ nếu quên tích Ô số 13 hoặc thiếu tên/quốc gia Ô số 7 thì Hải quan VN không mặc nhiên chấp nhận (từ chối ưu đãi, đề nghị cấp sửa đổi/cấp lại).
- Bỏ cụm ép `"mở đầu bác bỏ bằng Không được hoặc Không đúng"` ở `core/receptionist-brain.js:125` và `core/quyen-agent-loop.js:45`; tách rõ văn bản hết hiệu lực vs văn bản đang tạm ngưng (`46/2026/NĐ-CP`).
- Đạt `13/13 PASS_TIER1` + `31/31 PASS` trên `letan-web.uythacnhapkhau.com`, câu chào/hỗ trợ lành tính không mở đầu bằng `"Không được"`/`"Không đúng"`, rồi gửi báo cáo `measured` cho `oz/oz-kiem-dinh`.
