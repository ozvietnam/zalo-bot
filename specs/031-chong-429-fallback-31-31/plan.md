# Kế hoạch Spec 031 (`031-chong-429-fallback-31-31`)

1. `core/knowledge/oz-tri-thuc-co-so.json` (`71` dòng `< 180`): bổ sung `ngoại tệ` vào `thanh-toan-chinh-ngach-khong-doi-rmb` (dòng `67`), `không được` vào `ktcn-nd-37-2026` (dòng `31`) và `pin-lithium-van-chuyen-chung` (dòng `46`).
2. `core/quyen-tool-policy.js` (`isOffTopicNote`, dòng `134–135`, `< 250` dòng): loại thẻ SHTT khi khách nêu `"không logo"` / `"không nhãn hiệu"` (trừ câu hỏi trực diện về SHTT/giả mạo/GACC).
3. `test/core/grounding-xnk-028.test.mjs`: thêm TDD Spec 031 cho `gia_te`, `dong_phuc_khong_logo` offline và `XNK-01`/`XNK-13` `0-LLM`.
4. Chạy `4` cổng máy, `oz-pr-auditor`, PR xanh CI, gộp `main`, triển khai `livesite-letan-web`, đo sống `5/5` + `13/13 PASS_TIER1` + `31/31 PASS` (`PROBE_EXIT=0`) và gửi thư `measured` tới `oz/oz-kiem-dinh`.
