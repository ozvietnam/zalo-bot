# Kế hoạch Spec 020 (`020-on-dinh-agent-vong-5`)

## Phạm vi tệp thay đổi (đúng cấu trúc hiện có, `< 230` và `< 270` dòng)
- `core/quyen-tool-policy.js` (`< 230` dòng): mở rộng `GENERIC_Q_TOK`, siết `pickTimRow` (`score >= 2` cho truy vấn `>= 2` từ thực chất, bỏ dòng `- Loại khác`), nâng cấp `buildSafeFallbackFromTraces` (`overlap >= Math.min(2, qt.size)`, tối đa 2 ghi chú, hàm cắt câu sạch không đứt giữa chữ/ngày).
- `core/quyen-agent-loop.js` (`< 270` dòng): đổi thứ tự mô hình dự phòng mặc định `['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-lite-latest']`; thêm helper `callWithFallback`; cảnh báo `tim_ma_hs` nhiều từ không dấu; bỏ `tim_ma_hs` khỏi `declarations` sau `2` lần gọi; vòng cuối tổng hợp không `tools` khi đã có `traces` (giữ `roundCount <= maxRounds`); siết gợi ý `[Tự sửa]`.
- `services/webchat-demo/neural-wiring.js`: đồng bộ thứ tự `models` và đặt `maxRounds: 6` cho WebChat agent.
- Kiểm thử: `test/core/quyen-agent-loop.test.mjs`, `test/core/bao-mat-kiem-dinh-020.test.mjs`.
- Tài liệu & Wiki: `docs/ROADMAP.md`, `docs/wiki/tien-do.md`, `docs/wiki/log.md`.

## Constitution Check (Điều I–IX)
- **Điều I–II:** Không đụng `core/gate.js` hay `core/handoff*.js`; 100% tin đi qua một cửa gửi.
- **Điều III–IV:** Không nới lỏng `verifyGroundedReply`; mọi mã HS/thuế/số tiền phải có trong `traces` / `evidence`. Có test TDD đỏ trước và chạy đủ `npm test`, `npm run eval`, `kiem-wiki --nghiem`, `qa-that --mock`.
- **Điều V (Trọng yếu):** Tuyệt đối KHÔNG nhúng mã HS hay thuế suất cụ thể cho sản phẩm vào code hoặc prompt (`tim_ma_hs` giữ ví dụ test cũ `máy rửa mặt`/`4907`, toàn bộ cơ chế xử lý hoàn toàn tổng quát theo thuật toán).
- **Điều VI:** `0` dependency mới; `core/quyen-tool-policy.js < 230` dòng, `core/quyen-agent-loop.js < 270` dòng.
- **Điều VII–IX:** Không lộ secrets/token/PII/IP nội bộ trong code, test, hay tài liệu.
