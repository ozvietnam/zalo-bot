# Spec 031: Chống bão Gemini `http-429` cho dự phòng KB (`0-LLM`) & Khóa `31/31` Live Probes

## Ngữ cảnh
Trên `livesite-letan-web:cba82d7`, `5/5` Cổng thật và **`13/13 PASS_TIER1`** XNK holdout đều đã đạt. Khi chạy dồn `26` lượt gọi LLM liên tiếp (`sleep(1000)`), Gemini API gặp `http-429` trên cả 3 mô hình dự phòng cuối dãy, làm lộ khoảng trống tầng dự phòng `0-LLM`:
1. `ZALO-R8-03-gia-te-cho-den`: `buildSafeFallbackFromTraces` chỉ khớp `1 < 2` từ khóa (`'den'`) trên thẻ `thanh-toan-chinh-ngach-khong-doi-rmb` do thiếu `'te'` (`ngoại tệ`) trong `noiDung`, nên rơi `EMPTY_FALLBACK`.
2. `ZALO-R8-03-dong-phuc-khong-logo`: khi rơi `offlineFallback`, chữ `"đặt"` + `"logo"` kéo thẻ `[shtt-oem-2026]` đứng trước `[uy-thac-nhap-khau]` do `isOffTopicNote` chưa loại thẻ SHTT khi câu hỏi nêu `"không logo"`.
3. Dự phòng `0-LLM` cho `XNK-01` & `XNK-13` cần cụm `"không được"` trực tiếp trong `ktcn-nd-37-2026` và `pin-lithium-van-chuyen-chung` để vượt `REFUSAL_RE` ngay cả khi mất hoàn toàn LLM.

## Yêu cầu
- Cập nhật `ktcn-nd-37-2026`, `pin-lithium-van-chuyen-chung` (giữ 0 từ khóa máy khoan/8467), và `thanh-toan-chinh-ngach-khong-doi-rmb` (`core/knowledge/oz-tri-thuc-co-so.json`, `< 180` dòng).
- Mở rộng `isOffTopicNote` (`core/quyen-tool-policy.js`, `< 250` dòng) loại thẻ `[shtt-oem-2026]`/`186/2026/NĐ-CP` khi câu hỏi nêu `"không logo"` / `"không nhãn hiệu"`.
- Đo sống đạt `5/5` Cổng thật, `13/13 PASS_TIER1` và `31/31 PASS`, rồi gửi báo cáo `measured` tới `oz/oz-kiem-dinh`.
