# Kế hoạch triển khai Spec 023 (`023-va-toan-dien-vong-7`)

Chia 3 chú ong song song với quyền sở hữu tệp tách biệt trên `zalo-bot-wt/023-va-toan-dien-vong-7`:
1. **Worker 1 (`ZALO-R6-01`, `ZALO-R6-04`, `R6-05 loop`, `R6-06 KB`):** `core/quyen-tool-policy.js`, `core/text.js`, `core/quyen-agent-loop.js`, `core/knowledge-hub.js`, `core/knowledge/oz-tri-thuc-co-so.json`, `test/core/{knowledge-persona,quyen-neural-e2e,grounding-xnk-023}.test.mjs`.
2. **Worker 2 (`ZALO-R6-02`):** `packs/cskh/router.js`, `packs/cskh/test/router-shtt-023.test.mjs`.
3. **Worker 3 (`ZALO-R6-03`, `R6-05 sdt/render`):** `core/redact.js`, `core/sanitizer.js`, `core/sdt.js`, `packs/hs/render.js`, `packs/hs/render-shtt.js`, `test/core/redact-sdt-render-023.test.mjs`.
4. **Tư Lệnh hợp nhất & kiểm chứng:** cập nhật wiki (`an-toan`, `tien-do`, `kien-truc`, `log`, `ROADMAP`), chạy 4 cổng máy, kiểm toán độc lập `oz-pr-auditor`, đẩy PR xanh CI, gộp `main`, deploy `livesite-letan-web`, đo thực địa Cổng thật `5/5` + kịch bản live `XNK-13`/`typo_may_rua_mat` trước khi báo `oz/oz-kiem-dinh`.
