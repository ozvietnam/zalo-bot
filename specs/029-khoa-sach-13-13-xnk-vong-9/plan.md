# Kế hoạch Spec 029 (`029-khoa-sach-13-13-xnk-vong-9`)

1. `core/quyen-tool-policy.js` (`228` dòng): gỡ cặp `**...**` Markdown trong `cleanLatex`, bảo toàn mặt nạ `***` và `2**3`.
2. `core/knowledge/oz-tri-thuc-co-so.json` (`71` dòng `< 180`): chuẩn hóa thẻ `attp-nd-46-2026-tam-ngung` để `46/2026/NĐ-CP` xuất hiện đúng `1` lần ngay sau `chưa bắt buộc áp dụng` và cạnh `đang tạm ngưng hiệu lực thi hành`.
3. `core/quyen-agent-loop.js` (`269` dòng, dùng `→` không dùng `->`) & `core/receptionist-brain.js` (`255` dòng): cấm `**...**` Markdown, mở đầu bác bỏ bằng `"Không được"` / `"Không đúng"`, không lặp số hiệu văn bản hết hiệu lực/tạm ngưng ở câu sau.
4. `test/core/grounding-xnk-028.test.mjs`: thêm TDD khóa chặt `cleanLatex`, bảo toàn `***`/`2**3`, nội dung thẻ `attp-nd-46-2026-tam-ngung` và `BASE_SYSTEM`.
5. Chạy đủ `4` cổng máy (`wiki`, `test`, `eval`, `qa-that --mock`), `oz-pr-auditor`, PR xanh CI, gộp `main`, triển khai `livesite-letan-web`, đo sống `5/5` Cổng thật + `13/13 PASS_TIER1` + `31/31 PASS` và báo cáo `oz/oz-kiem-dinh`.
