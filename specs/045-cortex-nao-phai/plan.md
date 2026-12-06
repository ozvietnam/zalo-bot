# Kế Hoạch Triển Khai Spec 045 (`045-cortex-nao-phai`)

## Kiến trúc tệp & giới hạn dòng (`Điều VI`: `0` dependency ngoài, mỗi tệp lõi `< 300` dòng)
- `core/oz-cortex-adapter.js` (`< 175` dòng): `sanitizeCortexCard` (cổng lọc 4 chốt 1 chiều) + `loadSanitizedCortex` + `createCortexKnowledgeHub` (ưu tiên `Não Trái`, chỉ mở `Não Phải` qua cổng chính xác `CORTEX_ASK_RE` + `>= 3` từ khóa, `verifiedNumbers: []`).
- `core/knowledge/oz-cortex-sach.json` (`< 100` dòng, `86` thẻ): bản đồng bộ sạch từ `content-factory` `S-191`.
- `services/webchat-demo/neural-wiring.js` (giữ nguyên đúng `199` dòng): nối `createCortexKnowledgeHub` tại dòng `2` & dòng `40` cho cả `WebChat`, `Omnichannel` 6 mặt trận và `ai-live-v1`.
- `docs/tech-radar.json`: đăng ký `zalo-bot:quyen-cortex-right-brain` với chu kỳ rà soát `30` ngày (`xemLaiNgay: 2027-01-05`).
- `test/core/cortex-nao-phai-045.test.mjs`: kiểm thử TDD đầy đủ 4 chốt lọc, cách ly `allVerifiedNumbers()`, ưu tiên `Não Trái` thắng `Não Phải`, truy vấn thực chiến `< 15 ms` qua `FTS5` + `createReceptionistBrain` và `0` hồi quy `V14–V19`.

## Bảng đối chiếu Hiến pháp (`Constitution Check`)
- Điều I (Một cửa gửi): Đạt — adapter chỉ đọc dữ liệu, `0` gọi `.sendText`/`.sendVoice`.
- Điều III (Số tiền do code tra): Đạt — `allVerifiedNumbers()` trả về riêng số của `Não Trái`, thẻ câu chuyện Cortex có `verifiedNumbers: []`.
- Điều IV & VI (Offline test & `0` dependency): Đạt — dùng thuần `node:sqlite` / `core/knowledge-hub.js`, giữ nguyên các tệp lõi khóa dòng.
- Điều IX (Bí mật không bao giờ lộ): Đạt — `findLeak === null`, `cheSdt` sạch, `0` SĐT 10 số/MST/email/IP nội bộ trong toàn bộ `86` thẻ.
