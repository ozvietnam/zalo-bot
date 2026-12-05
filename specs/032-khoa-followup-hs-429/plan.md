# Kế hoạch Spec 032 (`032-khoa-followup-hs-429`)

1. `core/receptionist-brain.js` (`255` dòng `< 260`): mở rộng `SPEC_ANSWER_RE` (dòng `39`) và thêm `'gemini-3.5-flash'` vào `models` mặc định (dòng `129`).
2. `test/core/grounding-xnk-028.test.mjs`: thêm TDD xác nhận `Ca 2` follow-up `0-LLM` về `hs_lookup` và failover 3 mô hình qua `gemini-3.5-flash`.
3. Chạy `4` cổng máy, `oz-pr-auditor`, PR xanh CI, gộp `main`, triển khai `livesite-letan-web`, nghiệm thu `5/5` Cổng thật + `13/13 PASS_TIER1` + `31/31 PASS` (`PROBE_EXIT=0`), và gửi thư `measured` tới `oz/oz-kiem-dinh`.
