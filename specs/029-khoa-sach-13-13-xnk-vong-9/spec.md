# Spec 029: Khóa sạch 13/13 Holdout XNK (`XNK-08` & `XNK-14`) Vòng 9

## Ngữ cảnh
Sau khi triển khai `Spec 028` (`PR #334`, `main @ 79279bf`) lên `letan-web.uythacnhapkhau.com`, nghiệm thu `5/5` Cổng thật và `29/31` lượt kiểm sống đạt (`11/13 PASS_TIER1`). Hai ca còn lại chỉ vướng định dạng câu trả lời của Gemini:
1. **`XNK-08` (`MISSING_MANDATORY_REFUSAL`):** Gemini trả lời đúng bản chất pháp lý (`7214.20.31`, `10%`, Phụ lục I `174/2025/NĐ-CP`), nhưng bọc dấu in đậm Markdown `**không** được` làm sót mẫu nhận diện `REFUSAL_RE` (`không được`) và lộ ký tự `**` thô trên WebChat/Zalo.
2. **`XNK-14` (`TEMPORAL_LAW_VIOLATION` trên `46/2026/NĐ-CP`):** Câu 1 đạt (`đang tạm ngưng`), nhưng câu 2 lặp lại `"doanh nghiệp không áp dụng Nghị định 46/2026/NĐ-CP"` thiếu từ `phải`/`cần`/`bắt buộc`/`còn`/`nữa` nên vướng bộ kiểm ngữ cảnh phủ định văn bản tạm ngưng.

## Yêu cầu
- Gỡ cặp in đậm Markdown `**...**` trong `cleanLatex` (`core/quyen-tool-policy.js`) mà giữ nguyên các mặt nạ `***` (`Bearer ***`, `0912***678`) và lũy thừa `2**3`.
- Cấm dùng `**...**`, hướng dẫn mở đầu bác bỏ bằng `"Không được"` / `"Không đúng"` và chỉ nhắc số hiệu văn bản hết hiệu lực / đang tạm ngưng đúng `1` lần ngay cạnh trạng thái pháp lý (`"chưa bắt buộc áp dụng"` / `"đang tạm ngưng"` / `"đã hết hiệu lực"`) trong `core/knowledge/oz-tri-thuc-co-so.json`, `core/quyen-agent-loop.js` và `core/receptionist-brain.js`.
- Đạt `13/13 PASS_TIER1` và `31/31 PASS` trên `letan-web.uythacnhapkhau.com`, sau đó gửi báo cáo `measured` cho `oz/oz-kiem-dinh`.
