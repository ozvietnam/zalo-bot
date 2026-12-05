# Kế hoạch kỹ thuật Spec 038 (`038-khoa-song-kb-v14`)

1. **`core/quyen-tool-policy.js:130` (`OFF_TOPIC_RULES` — `thanh-toan-chinh-ngach-vnd-usd`):**
   - Bổ sung `khong\s+qua\s+(?:tai\s+khoan\s+)?ngan\s+hang` cạnh `ngoai\s+ngan\s+hang` (cả ở nhánh độc lập và nhánh sau `thanh\s+toan|chuyen\s+tien|coc`).
2. **`core/quyen-tool-policy.js:134,138,143` (`isOffTopicNote` — `shtt-oem-2026|shtt-cbpg`):**
   - Tiền xử lý `/(?<![\p{L}\p{N}])(?:hàng|đồ)\s+giá(?![\p{L}\p{N}])/giu` -> `'_hang_gia_tien_'` ở dòng `138`.
   - Thêm lookahead phủ định cho `(?:hang|do)\s+gia` ở dòng `134`.
   - Mở rộng nhánh loại trừ `logo` nội bộ/shop (`shop`, `tre\s+trung`, `custom`, `full`, ...) ở dòng `143`, đồng thời khóa `lv|dior|burberry|...` ở negative guard thương hiệu nổi tiếng.
3. **TDD:** Bổ sung kiểm thử trong `test/core/grounding-v14-037.test.mjs` và `test/core/brain-loop-v14-037.test.mjs`.
