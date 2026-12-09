# Plan 072 — Tổng Vệ Sinh #4

## Constitution Check
| Điều | Quy chuẩn | Trạng thái |
|---|---|---|
| I–II | Không sửa luồng gửi, `0` rò IP/bí mật | Đạt |
| VI | 0-dep, giữ `services/webchat-demo/server.js` `< 300` dòng (`276`) | Đạt |
| VIII | Khóa trần `ROADMAP.md` bằng TDD `test/core/repo-hygiene-072.test.mjs` | Đạt |
| IX | Wiki `kiem-wiki.mjs --nghiem` xanh `16/16` (giữ `docs/ROADMAP.md` `61–78` dòng) | Đạt |

## Phạm vi
- `docs/lich-su/roadmap-2026.md`, `docs/ROADMAP.md`, `.gitignore`, `docs/wiki/{tien-do,log}.md`
- `services/webchat-demo/server.js:76`, `addon/driver.js`, `scripts/giam-sat/issue.js:13`
- `test/core/repo-hygiene-072.test.mjs`
