# Spec 024 — Sửa lỗi re-arm `bo_sung_du_kien` cùng `maLuot` & gia cố `XNK-04/14/22`, hiệu năng `router`

## Bối cảnh
Khi nghiệm thu trực tiếp với Cổng OZ mới (`oz-gateway 0.1.0`) và kiểm thử sống trên `letan-web`:
1. **`bo_sung_du_kien` trả lại chính `maLuot` cũ (`Ca 2` hết hạn 110s):** Lượt 1 (`phan_loai_hs` → `CAN_DU_KIEN`) lưu dòng `jobs` ở trạng thái `done` với ràng buộc `UNIQUE(pack, ma_luot)` và gửi tin bằng khóa `outbox` `j:<conv>:<maLuot>`. Khi khách bổ sung dữ kiện ở lượt 2, `bo_sung_du_kien` trên `oz-gateway 0.1.0` trả `DANG_XU_LY` với cùng `maLuot` ("Tiếp tục hỏi ket_qua_phan_loai bằng chính maLuot này"), làm `store.jobs.add()` bị bắt lỗi `UNIQUE` và trả `null` (`jobs: 0`), khiến bot im lặng vĩnh viễn sau câu chờ.
2. **`XNK-04` lặp mã `9019.10.10`:** Khi khách hỏi áp `9019.10.10` để hưởng VAT 5%, Gemini gọi `tra_thue("9019.10.10")` và lặp lại mã `9019.10.10` khi từ chối, vi phạm `forbidden_hs_prefixes: ["9018", "9019"]`.
3. **`XNK-22` rớt fallback & `XNK-14`:** Khi `XNK-22` rơi về `buildSafeFallbackFromTraces`, thẻ `lcl-phu-phi-tri-gia-hq` đứng sau thẻ VAT 8% và bị cắt ở câu đầu `167/2025/NĐ-CP`, mất `39/2015/TT-BTC`, `60/2019/TT-BTC`, `trị giá giao dịch thực tế`, `khai trung thực`, `truy thu`, `xử phạt`.
4. **`hasAirSign` ở `packs/cskh/router.js:63`:** Thiếu neo `(?<![\d.,])` trước `\d+`, làm chuỗi 40.000 chữ số mất ~1,89s (kiến nghị hiệu năng từ kiểm toán Spec 023).

## Yêu cầu
- Không đổi lược đồ SQLite hiện có (`UNIQUE(pack, ma_luot)` giữ nguyên cho CSDL đang chạy trên prod). Cho phép tái vũ trang (re-arm) dòng `jobs` đã kết thúc (`done`/`expired`/`failed`) khi có cờ `rearm: true` (từ `boSung: true`), tăng bộ đếm `context.gen`, và gắn hậu tố `:r<gen>` cho khóa `idemKey` ở `core/jobs.js` mà vẫn bảo toàn chống trùng cho webhook/lỗi ngắt giữa chừng.
- Sửa `core/knowledge/oz-tri-thuc-co-so.json` (giữ `< 180` dòng, `21` thẻ) cho `XNK-04`, `XNK-14`, `XNK-22` và chặn backtracking `hasAirSign` ở `packs/cskh/router.js` (`< 220` dòng).
