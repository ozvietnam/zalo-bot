# Kế hoạch Spec 019 (`019-va-toan-dien-vong-5`)

## Phân công 3 luồng thợ cô lập (`A ∩ B = ∅`)
1. **`019-w1-vision-widget-voice` (`ZALO-R4-01`, `ZALO-R4-06 #5`):**
   - `packs/hs/vision.js`, `public/webchat/widget.js`, `services/webchat-demo/server.js`, `services/omnichannel/server.js`.
2. **`019-w2-pii-redact-hotline` (`ZALO-R4-03`, `ZALO-R4-06 #3/#4`):**
   - `core/redact.js`, `core/sanitizer.js`, `scripts/giam-sat/an-danh.js`, `core/customers.js`, `core/neural-context.js`, `packs/cskh/order-handoff.js`, `packs/cskh/index.js`.
3. **`019-w3-router-brain-stability` (`ZALO-R4-02`, `ZALO-R4-04`, `ZALO-R4-05`, `ZALO-R4-06 #1/#2/#6`):**
   - `packs/cskh/router.js`, `core/receptionist-brain.js`, `core/quyen-tool-policy.js`, `core/quyen-agent-loop.js`.

## Hợp nhất & Kiểm chứng
- Không thêm dependency, giữ mọi tệp sửa < 300 dòng (`core/media-minio.js` < 240, `packs/cskh/router.js` < 220).
- Bổ sung `test/core/bao-mat-kiem-dinh-019.test.mjs` (< 260 dòng) phủ đủ `ZALO-R4-01..06`.
- Đạt 4 cổng máy (`kiem-wiki --nghiem`, `npm test`, `npm run eval`, `qa-that --mock`) + kiểm toán độc lập `oz-pr-auditor` trước khi mở & gộp PR, triển khai `livesite-letan-web` và báo `oz/oz-kiem-dinh`.
