# Spec 065 — Trí Nhớ Khách Hàng Bền Vững >= 2 Năm & Khôi Phục Liền Mạch Phiên Đa Kênh

## Bối cảnh & Năm Nguyên Nhân Gốc Rễ Đã Đo Thực Chứng
Khách hàng phản ánh chờ vài chục phút quay lại chat thì Bé Quyên quên mất nội dung vừa trao đổi. Rà soát trên mã nguồn và container chạy sống (`chatbot.uythacnhapkhau.com`, `letan-web.uythacnhapkhau.com`, `oz-khach-api`) cho thấy **5 nguyên nhân gốc**:

1. **`SESSION_TTL_MS = 2 giờ` cắt trắng phiên & `packs/hs` mù ký ức dài hạn**: `core/store/state.js:49` xóa rỗng toàn bộ `sessions.get` khi `now - updated_at > 2h`; `packs/hs` không đọc hồ sơ dài hạn nên quay lại quên `hoSo`, `last.maHs`, `xungHoKhach`, hỏi ngược và phân loại nhầm (đã đo trên hội thoại thật `dc1664` vụ *"ấm tử sa"* → *"pha trà"*).
2. **Ổ đĩa ẩn danh trên Coolify xóa trắng `/app/data` khi `redeploy` + lỗi `widget.js` tự xóa `visitorId`**: Coolify app `temwix7sfkrojnhccqvh9woh` chưa gắn `persistent_storages` cho `/app/data`, làm mất `omnichannel.db`, `omnichannel-stitch.db`, `webchat-session.key` sau mỗi lần `redeploy`; `public/webchat/widget.js:160,165` xóa `visitorToken` trước khi xin lại phiên nên tự kích `403` và đổi `visitorId` mới.
3. **Kênh Zalo Bot / Zalo OA / Messenger không chạy `memorySummary` + ngưỡng `> 12` tin + bắt nhầm câu chào**: `memorySummary` chỉ gắn ở WebChat (`core/webchat-gateway.js:97`); khách chat `< 13` tin không có bản tóm tắt; regex `DEMAND_PRODUCT_RE` trong `core/memory-summary.js:16` bắt nhầm *"hóa chính ngạch giúp mình"* thành tên hàng.
4. **Cầu nối `oz-khach-api` bị `AbortError` (`40 ms`) và không đồng bộ/hồi sinh ký ức trọng yếu**: `core/khach-api-adapter.js:101` đặt `snapshotTimeoutMs = 40` ms gây `This operation was aborted`; `neural-wiring.js:148-152` chưa gửi `tomTatCuoc`, `matHangQuanTam`, `tuyenQuen`, `nhan`, `xungHo`/`tenHienThi` và chưa hồi sinh lạnh (`rehydrate`) khi SQLite cục bộ trống.
5. **Thiếu tầng Ký Ức Trọng Yếu Dài Hạn `>= 2 năm` (`730+` ngày) độc lập với phiên ngắn hạn**.

## Yêu cầu chức năng
1. Dựng mô-đun **`core/long-term-memory.js`** (`0-dep`, `node:sqlite`) lưu hồ sơ ký ức trọng yếu trượt hạn `>= 2 năm` (`730 ngày`, `LONG_TERM_RETENTION_MS`) + khôi phục phiên đang mở trong `24 giờ` (`CONTINUITY_WINDOW_MS`), ghi tức thì sau **mỗi lượt trên mọi kênh** (`Zalo Bot`, `Zalo OA`, `Messenger`, `WebChat`, `Personal`, `AI Live v1/v2`).
2. Tự động hồi sinh lạnh từ **`oz-khach-api`** (`PostgreSQL 16` vĩnh viễn) khi SQLite cục bộ trống hoặc khách đổi thiết bị/mất phiên, đồng thời đẩy đủ `tomTatCuoc`, `matHangQuanTam`, `tuyenQuen`, `nhan`, `xungHo`, `tenHienThi` ở `onTurnDone`.
3. Vá `core/memory-summary.js`, `core/khach-api-adapter.js` (timeout chuẩn `600/250 ms` + xóa BVDLCN `longTermMemory`), `public/webchat/widget.js` + `core/webchat-security.js` (giữ `visitorId` cũ & CORS credentials).
4. Trên hạ tầng vận hành thật: gắn `persistent storage` `/app/data` cho `temwix7sfkrojnhccqvh9woh` qua Coolify API, ghim `WEBCHAT_SECRET` và `SESSION_TTL_MS=86400000` (24 giờ) trên cả `chatbot.uythacnhapkhau.com` và `letan-web.uythacnhapkhau.com`.
