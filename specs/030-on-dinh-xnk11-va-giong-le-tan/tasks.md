# Danh sách việc Spec 030 (`030-on-dinh-xnk11-va-giong-le-tan`)

- [x] `T3001` Bổ sung `0%`, `124/2026/TT-BTC` & nhánh bác bỏ quên tích Ô 13 / thiếu Ô 7 vào `co-mau-e-acfta` (`core/knowledge/oz-tri-thuc-co-so.json:12-13`), bỏ ép mở đầu `"Không được"`/`"Không đúng"` trong `SYSTEM_PROMPT`/`BASE_SYSTEM` (`core/receptionist-brain.js:125`, `core/quyen-agent-loop.js:45`) + TDD `test/core/grounding-xnk-028.test.mjs`.
- [x] `T3002` Đồng bộ `ROADMAP.md` & `docs/wiki/{tien-do,an-toan,log}.md`, chạy `4` cổng máy (`EXIT=0`), `oz-pr-auditor` (`ĐẠT`), `PR #336` xanh CI, gộp `main` (`cba82d7`), triển khai `livesite-letan-web:cba82d7`, nghiệm thu sống `5/5` Cổng thật & `13/13 PASS_TIER1` XNK holdout (chuyển phần gia cố fallback `0-LLM` khi `http-429` sang Spec `031`).
