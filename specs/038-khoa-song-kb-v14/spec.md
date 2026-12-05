# Đặc tả Spec 038 (`038-khoa-song-kb-v14`) — Khóa 100% dự phòng `0-LLM` KB trên web sống

- **Bối cảnh:** Sau khi triển khai `Spec 037` (`PR #344` / `7f2387a`), kiểm chứng sống `30` ca Vòng 13 trên `letan-web` giữa lúc `GEMINI_API_KEY` trả `429` cho thấy `2` ca `0-LLM` ở `core/quyen-tool-policy.js`:
  1. `"Thanh toán quốc tế tự do không qua ngân hàng"` bị `OFF_TOPIC_RULES` dòng `130` lọc mất thẻ `[thanh-toan-chinh-ngach-vnd-usd]` nên rơi về `EMPTY_FALLBACK`.
  2. `"Đặt làm bàn hàng giá bán lẻ"`, `"Đặt làm ghế đồ giả mây"`, `"Đặt làm áo thun in logo trẻ trung cho shop"` bị kéo nhầm thẻ `[shtt-cbpg]` / `[shtt-oem-2026]` trong `offlineFallback` do `OFF_TOPIC_RULES` dòng `134` và nhánh miễn `logo` dòng `143` của `isOffTopicNote`.
- **Mục tiêu:** Đóng dứt điểm cả 2 điểm trên trong `core/quyen-tool-policy.js` (giữ `wc -l <= 229`), giữ nguyên mọi ca bảo vệ cũ (`"Đặt làm kính mắt hang gia"`, `"in logo Dior/LV"`, `"Thanh toán tự do qua ngân hàng"`), đạt `30/30` ca kiểm chứng sống.
