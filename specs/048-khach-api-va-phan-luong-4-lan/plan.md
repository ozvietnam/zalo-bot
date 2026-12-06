# Plan — Spec 048 (`048-khach-api-va-phan-luong-4-lan`)

## Constitution Check (Điều I–IX)
- **Điều I (Một cửa gửi):** Toàn bộ tin ra giữ nguyên qua `core/gate.js`; mọi tệp mới trong `core/` & `services/` có `0` lời gọi `.sendText`/`.sendVoice`.
- **Điều II (Người trước máy):** `trangThaiPhong === 'HUMAN'` ở `ngu-canh` hoặc `409 PHIEN_BAN_CU_HUMAN` ở `cap-nhat-luot` chuyển phòng cục bộ về `'human'` ngay, bot im 100%.
- **Điều III (Money Check):** `SPAM_STATIC_REPLY` có `0` con số tiền; không nạp số chưa kiểm chứng vào `evidence`.
- **Điều VI (0 dependency, < 300 dòng):** `package.json` giữ `0` dependency; `core/engine.js` giữ nguyên `341` dòng; mọi tệp sửa/mới trong `core/`, `channels/`, `public/`, `services/` đều `< 300` dòng (`wc -l`).
- **Điều IX (Bảo mật):** Lọc đệ quy `TRUONG_CAM_ERP` (`priceCny`, `rmb`, `orderLedger`, `tk131`, `tk331`, `noteNoiBo`), che PII (`redact` + `cheSdt`), ẩn `toChucTen` khi `daXacThuc !== true`, và xác minh `X-OZ-Chu-Ky` qua `timingSafeEqual` trên `Buffer` thô.
