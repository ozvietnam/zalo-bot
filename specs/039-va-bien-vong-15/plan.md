# Plan 039 (`039-va-bien-vong-15`)

## Ranh giới cấu trúc & Trần số dòng Hiến pháp
- `0` package runtime mới (`package.json`).
- Chỉ chỉnh sửa đúng các mô-đun có sẵn theo 4 nhóm sở hữu độc lập + 4 tệp kiểm thử TDD mới + cập nhật 2 assertion cũ ở `grounding-v12-035.test.mjs:30` & `grounding-v13-036.test.mjs:67`:
  1. **Nhóm 1 (KB / Policy / Text):** `core/knowledge-hub.js` (`<= 199`), `core/quyen-tool-policy.js` (`<= 229`), `core/text.js` (`<= 109`), `test/core/grounding-v15-039.test.mjs`.
  2. **Nhóm 2 (Brain / AgentLoop):** `core/receptionist-brain.js` (`<= 259`), `core/quyen-agent-loop.js` (`<= 269`), `test/core/brain-loop-v15-039.test.mjs`.
  3. **Nhóm 3 (CSKH Router / Render HS & SHTT):** `packs/cskh/router.js` (`<= 218`, xuất `BRANDS`), `packs/hs/render.js` (xuất `cleanHsDigits`), `packs/hs/giong-quyen.js` (`<= 151`), `packs/hs/render-shtt.js` (`< 300`), `test/core/router-render-v15-039.test.mjs`.
  4. **Nhóm 4 (Redact & SĐT):** `core/redact.js` (`<= 199`), `core/sdt.js` (`<= 244`), `core/customers.js` (`<= 275`), `test/core/security-redact-v15-039.test.mjs`.
  5. **Nhóm 5 (Spec / Wiki / Cổng đo):** `specs/038-khoa-song-kb-v14/tasks.md`, `specs/039-va-bien-vong-15/*`, `docs/ROADMAP.md`, `docs/wiki/{tien-do,an-toan,log}.md`.

## Cổng kiểm bắt buộc trước & sau gộp `main`
- `node scripts/kiem-wiki.mjs --nghiem` (`16/16` ĐẠT)
- `npm test` (đạt 100%, `0` fail, `0` skip)
- `npm run eval` (`33/33` ĐẠT)
- `node scripts/qa-that.mjs --mock && rm -rf qa-that` (`15/15` ĐẠT)
- Kiểm toán chéo `oz-pr-auditor` (`VERDICT: ĐẠT`) + GitHub CI (`CI/test`, `CI/wiki`) xanh + triển khai `livesite-letan-web` + `nghiem-thu-cong-that.mjs` (`5/5`) + dò sống V15.
