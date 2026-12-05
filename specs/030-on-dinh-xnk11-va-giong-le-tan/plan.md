# Kế hoạch Spec 030 (`030-on-dinh-xnk11-va-giong-le-tan`)

1. `core/knowledge/oz-tri-thuc-co-so.json` (`71` dòng `< 180`): cập nhật thẻ `co-mau-e-acfta` đủ `0%`, `124/2026/TT-BTC` và nhánh bác bỏ quên tích Ô 13 / thiếu Ô 7.
2. `core/receptionist-brain.js` (`255` dòng) & `core/quyen-agent-loop.js` (`269` dòng): bỏ ép mở đầu `"Không được"`/`"Không đúng"`, giữ lệnh cấm `**...**` và tách rõ câu văn bản hết hiệu lực vs tạm ngưng.
3. `test/core/grounding-xnk-028.test.mjs`: thêm TDD khóa `co-mau-e-acfta` và prompt sạch.
4. Chạy `4` cổng máy, `oz-pr-auditor`, PR xanh CI, gộp `main`, triển khai `livesite-letan-web`, đo sống `5/5` + `13/13 PASS_TIER1` + `31/31 PASS`, và gửi thư `measured` tới `oz/oz-kiem-dinh`.
