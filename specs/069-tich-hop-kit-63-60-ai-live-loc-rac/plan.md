# Plan 069: Tích hợp Kit #63 & Kit #60 vào `zalo-bot`

## Constitution Check
| Điều | Quy tắc Hiến pháp | Đánh giá |
|---|---|---|
| I | Chỉ `core/gate.js` được gửi tin; gói chỉ trả dữ liệu | Đạt (`0` lời gọi `sendText`/`sendVoice` trong mã mới/sửa) |
| II | Phòng `human` im 100%; chuyển nhân viên giữ nguyên | Đạt (`finishTurn` luôn giữ nhánh `isHuman` / `st === 'human'`) |
| III | Số tiền & mã do công cụ Cổng trả (`verifyGroundedReply` / `moneyCheck`) | Đạt (nâng trần `4 -> 6` giữ `tra_hieu_luc_van_ban`/`hoi_phap_luat` để không rớt grounding) |
| IV | Test đỏ trước (TDD) + `eval` xanh | Đạt (`test/core/kit-63-60-069.test.mjs`) |
| V | Tri thức một nhà | Đạt (MCP 2026-07-28 Stateless + fallback 2025-06-18) |
| VI | `0` dependency ngoài; mỗi tệp `< 300` dòng; khớp wiki | Đạt (tách `core/live-lifecycle-kit.js` `< 240` dòng để giữ `ai-live-v2-helper.js <= 195`, `ai-live-bridge.js <= 255`, `quyen-parallel-tools.js <= 120`, `quyen-agent-loop.js <= 268`, `quyen-tool-policy.js <= 229`, `long-term-memory.js < 260`, `neural-wiring.js === 199`, `khach-api-adapter.js === 267`) |
| IX | Không lộ bí mật, SĐT, đường dẫn, mạng nội bộ | Đạt (`holdbackChars >= 24..96`, `findLeak`/`redact`, `0` IP mạng nội bộ) |

## Lý do cấu trúc tệp ngoài `core/` cũ
- Tạo thêm `core/live-lifecycle-kit.js` (`< 240` dòng, `0` dependency ngoài) để chứa 4 hàm thuần túy từ Kit `#63` & `#60` (`extractSpeculativeTargets`, `selectLiveToolBudget`, `createSafeSentenceStreamer`, `filterMicroConversationNoise`), nhằm giữ nguyên mọi tệp hiện có dưới ngưỡng trần dòng khắt khe được khóa trong các bộ test cũ (`ai-live-v2-helper.js <= 195`, `quyen-tool-policy.js <= 229`, `quyen-parallel-tools.js <= 120`, `long-term-memory.js < 260`).

## Các tệp dự kiến tạo/cập nhật
- `core/live-lifecycle-kit.js` (mới, `< 240` dòng)
- `core/ai-live-v2-helper.js` (`<= 195` dòng)
- `core/ai-live-bridge.js` (`<= 255` dòng)
- `core/quyen-parallel-tools.js` (`<= 120` dòng)
- `core/quyen-agent-loop.js` (`<= 268` dòng)
- `core/quyen-tool-policy.js` (`<= 229` dòng)
- `core/long-term-memory.js` (`< 260` dòng)
- `core/time.js` (`< 80` dòng)
- `services/omnichannel/server.js` (`<= 292` dòng) & `services/webchat-demo/server.js` (`<= 280` dòng)
- `test/core/kit-63-60-069.test.mjs` (mới, TDD 6 nhóm test)
- `docs/ROADMAP.md`, `docs/wiki/{an-toan,tien-do,log,nao-ai}.md`
