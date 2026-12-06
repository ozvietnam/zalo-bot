# Plan 042 (`042-va-bien-vong-18`)

## Ranh giới cấu trúc & Trần số dòng Hiến pháp
- `0` package runtime mới; `0` tệp kiểm thử cũ bị sửa; chỉ sửa đúng 8 tệp sản xuất theo 3 nhóm sở hữu độc lập + 3 bộ TDD `*-v18-042.test.mjs` + Spec/Roadmap/Wiki:
  1. `packs/cskh/router.js` (`<= 218`, thực đo `218`), `core/quyen-tool-policy.js` (`<= 229`, thực đo `229`), `core/text.js` (`<= 109`, thực đo `109`), `test/core/grounding-v18-042.test.mjs`.
  2. `core/receptionist-brain.js` (`<= 259`, thực đo `259`), `core/quyen-agent-loop.js` (`<= 269`, thực đo `263`, `0` `'->'` trong `BASE_SYSTEM`), `test/core/brain-loop-v18-042.test.mjs`.
  3. `core/redact.js` (`<= 199`, thực đo `167`), `core/sdt.js` (`<= 244`, thực đo `221`), `core/customers.js` (`<= 275`, thực đo `263`), `test/core/security-redact-v18-042.test.mjs`.
  4. `specs/041-va-bien-vong-17/tasks.md`, `specs/042-va-bien-vong-18/*`, `docs/ROADMAP.md`, `docs/wiki/{tien-do,an-toan,log}.md`.

## Cổng kiểm bắt buộc
- `node scripts/kiem-wiki.mjs --nghiem`, `npm test`, `npm run eval`, `node scripts/qa-that.mjs --mock && rm -rf qa-that`, `oz-pr-auditor` (`VERDICT: ĐẠT`), GitHub CI (`CI/test`, `CI/wiki`), triển khai `livesite-letan-web` + `nghiem-thu-cong-that.mjs` + dò sống V18 trên `https://letan-web.uythacnhapkhau.com/`.
