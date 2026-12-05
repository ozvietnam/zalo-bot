# Plan 040 (`040-va-bien-vong-16`)

## Ranh giới cấu trúc & Trần số dòng Hiến pháp
- `0` package runtime mới; chỉ sửa đúng các tệp sẵn có theo 4 nhóm sở hữu độc lập + 4 bộ test `*-v16-040.test.mjs` + nới ngưỡng timer `grounding-v11..v13` + cập nhật Spec/Roadmap/Wiki:
  1. `core/quyen-tool-policy.js` (`<= 229`), `core/text.js` (`<= 109`), `test/core/grounding-v16-040.test.mjs` (+ `grounding-v11..v13` timer threshold).
  2. `core/receptionist-brain.js` (`<= 259`), `core/quyen-agent-loop.js` (`<= 269`), `test/core/brain-loop-v16-040.test.mjs`.
  3. `packs/cskh/router.js` (`<= 218`), `packs/hs/render.js` (`614`), `packs/hs/render-shtt.js` (`< 300`), `test/core/router-render-v16-040.test.mjs`.
  4. `core/redact.js` (`<= 199`), `core/sdt.js` (`<= 244`), `core/customers.js` (`<= 275`), `test/core/security-redact-v16-040.test.mjs`.
  5. `specs/039-va-bien-vong-15/tasks.md`, `specs/040-va-bien-vong-16/*`, `docs/ROADMAP.md`, `docs/wiki/{tien-do,an-toan,log}.md`.

## Cổng kiểm bắt buộc
- `node scripts/kiem-wiki.mjs --nghiem`, `npm test`, `npm run eval`, `node scripts/qa-that.mjs --mock && rm -rf qa-that`, `oz-pr-auditor` (`VERDICT: ĐẠT`), GitHub CI (`CI/test`, `CI/wiki`), triển khai `livesite-letan-web` + `nghiem-thu-cong-that.mjs` + dò sống V16.
