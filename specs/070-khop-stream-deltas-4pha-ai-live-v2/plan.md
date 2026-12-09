# Plan 070: Khớp `streamDeltas: true` & 4 pha NDJSON với `ai-live`

## Constitution Check
| Điều | Quy tắc Hiến pháp | Đánh giá |
|---|---|---|
| I | Chỉ `core/gate.js` gửi tin; gói trả dữ liệu | Đạt (`0` lời gọi gửi tin ngoài HTTP stream bridge) |
| III | Số liệu do công cụ Cổng trả | Đạt (không đổi logic grounding) |
| IV | Test Đỏ trước + `eval` xanh | Đạt (`test/core/ai-live-4pha-070.test.mjs`) |
| VI | `0` dependency ngoài; `< 300` dòng; khớp wiki | Đạt (`core/ai-live-v2-helper.js <= 195`, `core/ai-live-bridge.js <= 255`, `neural-wiring.js === 199`) |
| IX | Không lộ bí mật/PII qua chunk | Đạt (`createSafeSentenceStreamer` + `sanitizeValue` trên mọi frame) |

## Tệp chạm tới
- `core/ai-live-bridge.js` (`<= 255` dòng)
- `core/ai-live-v2-helper.js` (`<= 195` dòng)
- `test/core/ai-live-4pha-070.test.mjs` (TDD Đỏ -> Xanh)
- `docs/ROADMAP.md`, `docs/wiki/{an-toan,tien-do,log,nao-ai}.md`
