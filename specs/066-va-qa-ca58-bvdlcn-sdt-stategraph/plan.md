# Plan 066: Kiến trúc & danh sách tệp sửa QA Ca 58

## Nguyên tắc bảo toàn giới hạn Hiến Pháp
- Không thêm dependency, giữ mọi tệp `< 300` dòng và tôn trọng tuyệt đối khóa dòng hiện có:
  - `core/khach-api-adapter.js`: `267` dòng (`TRUONG_CAM_ERP_CHUAN.size === 6`)
  - `core/receptionist-brain.js`: `258` dòng
  - `core/oz-state-graph.js`: `194` dòng
  - `services/webchat-demo/neural-wiring.js`: `199` dòng
  - `services/omnichannel/server.js`: `292` dòng
  - `core/identity-stitch.js`: `243` dòng (hoặc cập nhật khớp `docs/wiki/an-toan.md`)

## Tệp thay đổi
1. `core/store/records.js`, `core/store/state.js`, `core/store.js`: thêm `audit.lastEraseAt(convId)`, `sessions.delete(key)`, và `onErase`/`emitErase`.
2. `core/handoff-hoso.js`, `core/attribution-store.js`, `core/long-term-memory.js`: xoá toàn diện theo `convId` + `khachId` + session keys (`graph:*`, `ailive:*`), bỏ giới hạn 20 dòng `byChat` trong `hasNewerErase`.
3. `core/identity-stitch.js`: siết `isVerifiedTrustChan` chỉ cho `zalo_personal`, kiểm `lastEraseAt`, đăng ký `store.onErase`.
4. `core/khach-api-adapter.js`, `core/webhook.js`, `services/webchat-demo/neural-wiring.js`, `services/omnichannel/server.js`: nối đủ bộ nhớ khi khởi tạo webhook outbox, lọc chuỗi tiền tệ cấm trước khi gọi `oz-khach-api`, xả RAM `khachRoomState` / `triageByConv` khi `erase`.
5. `core/receptionist-brain.js`, `core/oz-state-graph.js`, `packs/hs/giong-quyen.js`, `core/ai-live-v2-helper.js`, `public/webchat/widget.js`: vá P2 & P3.
6. Bộ test mới `test/core/qa-ca58-066.test.mjs` + cập nhật `phoneVerified: true` cho các fixture chủ sở hữu hợp lệ trong `identity-stitch.test.mjs`, `bao-mat-kiem-dinh-017.test.mjs`, `erp-reception.test.mjs`, `khach-api-048.test.mjs`, `long-term-memory-065.test.mjs`.
