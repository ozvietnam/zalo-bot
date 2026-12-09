# Plan 071 — Phân ngưỡng cước Phương án B

## Constitution Check
| Điều | Quy chuẩn | Trạng thái Spec 071 |
|---|---|---|
| I | Chỉ `core/gate.js` gửi tin | Đạt (`0` thay đổi gửi tin) |
| II | Không rò PII / IP nội bộ | Đạt (`0` địa chỉ nội bộ hay bí mật) |
| III | Số tiền từ code / evidence | Đạt (`moneyCheck: true` xanh cho cả `local-table` & `oz-freight-api` v2) |
| IV | Fallback an toàn không chết bot | Đạt (`>= 100 kg`/chính ngạch lỗi HTTP rơi về `local-table`) |
| V | Không bịa dữ liệu thuế / HS | Đạt (giữ rào `core/` sạch từ khóa cấm) |
| VI | 0-dep, mỗi tệp `< 300` dòng | Đạt (`freight-neural-adapter` `< 160`, `router` giữ `218`, `neural-hook` giữ `116`, `oz-state-graph` giữ `194`) |
| VII | Sai thì dừng, idempotent | Đạt |
| VIII | Eval + Unit Test đầy đủ | Đạt (`freight-option-b-071.test.mjs`, `npm test`, `npm run eval`) |
| IX | Wiki khớp code | Đạt (`kiem-wiki.mjs --nghiem`) |

## Phạm vi tệp thay đổi
- `core/freight-neural-adapter.js`: thêm `formalMinKg = 100` & nhận diện `isFormal` / `FORMAL_FREIGHT_RE` trên `normVi`, chỉ gọi HTTP `oz-freight-api` khi `allowLiveHttp`.
- `packs/cskh/router.js`: giữ đúng `218` dòng; thêm `gom cont` vào `RE_TIER1_FREIGHT`, lookahead `itemMatch`, và trả `isFormal` trong `parseFreightParams`.
- `packs/cskh/neural-hook.js`: giữ đúng `116` dòng; truyền `rawText` vào `freightAdapter.quote`.
- `core/oz-state-graph.js`: giữ đúng `194` dòng; truyền `rawText` vào `fanOutToolsN5` → `freightAdapter.quote`.
- `test/core/freight-option-b-071.test.mjs` & `test/core/freight-v2-adapter-068.test.mjs`.
- `docs/ROADMAP.md`, `docs/wiki/{nao-ai,tien-do,log}.md`.
