# Kế hoạch kiến trúc Spec 056 (`056-ke-thua-bui-tam-fange-hermes`)

## 1. Tệp tạo mới (khai báo theo `AGENTS.md`)
- `core/hermes-cskh-playbook.js` (`< 180` dòng, `0-dep`): chứa `BUI_TAM_PERSONA`, `BUI_TAM_STYLE_RULES`, `ICON_ACK_REPLY`, `FORBIDDEN_CSKH_QUESTION_RE`, các bộ phát hiện thuần (`isMetaSystemOrAutoEcho`, `isMetaCommentMarkerOnly`, `stripMetaCommentMarkers`, `isIconOrStickerOnly`, `nhanDienChanDungKhach`, `nhanDienPhanDoi`).
- `test/core/hermes-bui-tam-fange-056.test.mjs`: kiểm thử toàn diện 5 trụ của Spec 056, kiểm soát trần dòng và bảo toàn Điều I–IX.

## 2. Tệp hiện có được cập nhật & giới hạn dòng
- `core/quyen-persona.js` (`< 160` dòng): tích hợp `PERSONA_PRESETS['bui-tam']` & `resolvePersonaPreset`, bảo toàn đầu ra `kenh11` mặc định của `QUYEN_PERSONA`.
- `core/human-detector.js` (`< 110` dòng): bỏ qua echo hệ thống / `AUTO_REPLY` của Meta trước khi đánh dấu nhân viên gõ tay (`PHÒNG-NGƯỜI-GIẢ`).
- `channels/messenger.js` (`< 295` dòng): đánh dấu `isCommentMarker: true` cho tin chỉ có banner bình luận Meta và phân loại lỗi quá cửa sổ 24 giờ (`outside24hWindow: true`, `tamThoi: false`).
- `packs/cskh/index.js` (`< 260` dòng): giữ im `0` tin cho `isCommentMarker`, trả `ICON_ACK_REPLY` cho `[nhãn dán]`/`👍`, và không đẩy STK ngân hàng / `VietQR` trực tiếp lên kênh `messenger` ở Nấc 4 (`handoff` về Zalo/hotline chính thức). Không sửa `packs/cskh/router.js` (giữ `218` dòng).
- `core/triage-router.js` (`< 240` dòng): gắn `chanDung` thụ động + gợi ý đồng điệu phản đối vào cuối `verified_facts`, lọc câu hỏi cấm khỏi `next_best_questions`.
- `core/receptionist-brain.js` (`=== 258` dòng), `services/webchat-demo/neural-wiring.js` (`=== 199` dòng), `services/omnichannel/server.js` (`285` dòng): nối nhận diện icon và ngữ cảnh nhân vật theo kênh đúng trần dòng đã khóa.
- `core/knowledge/oz-cortex-sach.json` (`< 100` dòng, `190` thẻ, `phienBan: "2.3.0"`) & `core/oz-cortex-adapter.js` (`=== 169` dòng): thêm `8` thẻ `cf-hm-201-01..08` (`0` CJK, `0` tiền minh họa) và từ khóa kích hoạt `Não Phải`.
- `docs/ROADMAP.md`, `docs/wiki/{quan-he-vps-201,an-toan,tien-do,log}.md`, `test/core/cortex-{nao-phai-045,4-mang-047,r20-049,w02-055}.test.mjs`.
