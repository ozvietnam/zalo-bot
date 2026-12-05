# Kế hoạch Spec 018 (`018-siet-bao-mat-va-xnk-vong-3`)

## Cấu trúc tệp & Ràng buộc Hiến pháp Điều I–IX
- **0 runtime dependency (`Điều VI`):** Chỉ dùng thư viện chuẩn Node 22+.
- **Một cửa gửi (`Điều I`):** Chỉ `core/gate.js` gọi `channel.sendText` / `channel.sendVoice`.
- **Giới hạn độ dài (`Điều VI`):** Mọi tệp trong `core/`, `services/`, `public/`, `packs/cskh/` giữ `< 300` dòng; riêng `core/media-minio.js` giữ `< 240` dòng (`test/core/media-minio.test.mjs:386`). Không tạo tệp mới ngoài cấu trúc đã khai báo trong plan này.
- **Không lộ bí mật/IP nội bộ (`Điều IX`):** Dùng biến giả định công khai trong test/wiki; cập nhật số dòng `wc -l` chính xác trên `docs/wiki/an-toan.md` và `docs/wiki/trien-khai-van-hanh.md`.

## Phân công 3 luồng thợ cô lập (không chồng tệp)
1. **Luồng 1 (`018-w1-ssrf-gateway`) — `ZALO-R3-01`, `ZALO-R3-06`, `ZALO-R3-07 (#1,#2,#3,#5,#7)`:**
   - Tệp sở hữu: `core/ssrf-guard.js`, `core/media-minio.js`, `packs/hs/vision.js`, `packs/hs/flow-photo.js`, `core/webchat-gateway.js`, `core/identity-stitch.js`, `public/webchat/widget.js`, `services/webchat-demo/server.js`, `services/omnichannel/server.js`, kèm `test/core/ssrf-guard.test.mjs`, `test/core/media-minio.test.mjs`, `test/core/webchat-gateway.test.mjs`, `test/core/identity-stitch.test.mjs`, `test/core/bao-mat-kiem-dinh-016.test.mjs`.
2. **Luồng 2 (`018-w2-pii-sdt`) — `ZALO-R3-03`, `ZALO-R3-05`:**
   - Tệp sở hữu: `core/config.js`, `core/sdt.js`, `core/sanitizer.js`, `core/redact.js`, `scripts/giam-sat/an-danh.js`, kèm `test/core/config.test.mjs`, `test/core/sdt.test.mjs`, `test/core/sanitizer.test.mjs`, `test/core/redact.test.mjs`, `test/giam-sat/an-danh.test.mjs`.
3. **Luồng 3 (`018-w3-xnk-injection`) — `ZALO-R3-02`, `ZALO-R3-04`, `ZALO-R3-07 (#4,#6)`:**
   - Tệp sở hữu: `packs/cskh/router.js`, `packs/cskh/index.js`, `core/receptionist-brain.js`, `core/quyen-agent-loop.js`, `core/quyen-tool-policy.js`, `core/knowledge-hub.js`, `services/webchat-demo/neural-wiring.js`, kèm `test/core/receptionist-brain.test.mjs`, `test/core/quyen-agent-loop.test.mjs`, `test/core/knowledge-persona.test.mjs`, `test/core/neural-context.test.mjs`.
4. **Hợp nhất & Xác minh (`T1804`):**
   - Hợp nhất 3 nhánh thợ vào `018-siet-bao-mat-va-xnk-vong-3`, viết bộ kiểm thử tổng hợp `test/core/bao-mat-kiem-dinh-018.test.mjs` (< 280 dòng), cập nhật `docs/ROADMAP.md` & `docs/wiki/*`, chạy trọn 4 cổng máy (`kiem-wiki --nghiem`, `npm test`, `npm run eval`, `qa-that --mock`) + kiểm toán độc lập `oz-pr-auditor`, gộp `main` qua `PR`, triển khai & nghiệm thu `livesite-letan-web`, gửi thư báo cáo `oz/oz-kiem-dinh`.
