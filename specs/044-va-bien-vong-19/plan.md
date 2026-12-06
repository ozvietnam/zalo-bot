# Kế hoạch Triển khai Spec 044 (`044-va-bien-vong-19`)

- Thực hiện bằng `3` luồng song song không chồng tệp trên worktree `044-va-bien-vong-19` từ `main @ b95daf4`:
  - **Ong 1 (`ZALO-R18-02`):** `core/quyen-tool-policy.js` (`229` dòng), `core/text.js` (`109` dòng), `packs/cskh/router.js` (`218` dòng), `test/core/grounding-v19-044.test.mjs`.
  - **Ong 2 (`ZALO-R18-03`):** `core/receptionist-brain.js` (`259` dòng), `core/quyen-agent-loop.js` (`265` dòng), `test/core/brain-loop-v19-044.test.mjs`.
  - **Ong 3 (`ZALO-R18-01` & `ZALO-R18-04`):** `core/redact.js` (`169` dòng), `core/sdt.js` (`233` dòng), `core/customers.js` (`263` dòng), `test/core/security-redact-v19-044.test.mjs`.
- Đồng bộ `docs/wiki/{an-toan,tien-do,log}.md`, `docs/ROADMAP.md`, `specs/042-va-bien-vong-18/tasks.md` và `specs/044-va-bien-vong-19/*`.
- Chạy `kiem-wiki.mjs --nghiem`, `npm test`, `npm run eval`, `qa-that.mjs --mock`, `0` sửa test cũ; mở PR `#352`, qua kiểm toán độc lập `oz-pr-auditor` + GitHub CI, gộp `main`, triển khai `livesite-letan-web`, nghiệm thu Cổng thật `5/5` + chạy `probe-v19-live.mjs` kiểm sống `22/22` ca trên `https://letan-web.uythacnhapkhau.com/`, và gửi báo cáo `measured` cho `oz/oz-kiem-dinh`.
