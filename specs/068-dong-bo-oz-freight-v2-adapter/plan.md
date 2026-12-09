# Plan 068: Đồng bộ `core/freight-neural-adapter.js` với `oz-freight-api` v2

## Constitution Check
| Điều | Yêu cầu | Tuân thủ |
|---|---|---|
| Điều I | Chỉ `core/gate.js` gửi tin | Đạt (`0` thay đổi gửi tin) |
| Điều III | Không bịa số tiền, qua `moneyCheck: true` | Đạt (`unitPrice`/`totalVnd`/`raw` đưa vào `evidence`) |
| Điều V | `0` dependency ngoài | Đạt |
| Điều VI | Mỗi tệp `< 300` dòng | Đạt (`core/freight-neural-adapter.js` `< 160` dòng) |

## Tệp thay đổi
- `core/freight-neural-adapter.js`: bổ sung ánh xạ request v2 (`from`, `to`, `mode: 'land'`, `weight_kg`, `volume_cbm`) + chuẩn hóa response v2 (`options` + `de_xuat_nhanh`).
- `test/core/freight-v2-adapter-068.test.mjs`: TDD Đỏ → Xanh cho hợp đồng v2 + `moneyCheck: true` + `general`.
- `docs/ROADMAP.md`, `docs/wiki/{tien-do,log,nao-ai}.md`: cập nhật Spec 068.
