# Plan Spec 063

## Lý do thêm tệp ngoài cấu trúc gốc
- `core/ai-live-v2-helper.js` (`<= 225` dòng): tách xử lý nén khẩu ngữ Live (`compressLiveSpeech`), trích xuất thẻ màn hình (`extractLiveScreenCard`), khử nhiễm `nguCanhKhach`/`factKeyDaBiet` (`sanitizeLiveCustomerContext`), rút `factKeyMoi`, và hàm điều phối `createNeuralAiLiveAskHandler` để giữ nguyên trần dòng cứng `services/webchat-demo/neural-wiring.js === 199` dòng và `core/ai-live-bridge.js < 260` dòng.
- `test/core/ai-live-v2-ndjson-063.test.mjs` (`< 290` dòng): bộ TDD kiểm chứng hợp đồng `ai-live-v2` NDJSON hai pha, tương thích ngược `ai-live-v1`, nén `<= 45` chữ giữ cụm hiệu lực, bảo mật chống bịa & khóa xưng hô bền.

## Constitution Check
- **Điều I (Một cửa gửi):** Đạt — 0 gọi `.sendText`/`.sendVoice` trong mọi tệp mới/sửa.
- **Điều II (Người trước máy):** Đạt — giữ nguyên hành vi nhường phòng `human` và `chuyenNguoi`.
- **Điều III (Số tiền do code tra):** Đạt — áp dụng `verifyGroundedReply` và `sanitizeMoney`/che PII trên cả `loiNoi`, `vanBanHienThi` và `manHinh`.
- **Điều VI (Đơn giản, 0-dep, <300 dòng):** Đạt — `0-dependency`, mọi tệp mới `< 230` dòng, giữ `services/webchat-demo/neural-wiring.js === 199` dòng và `core/quyen-agent-loop.js <= 268` dòng.
- **Điều IX (Bí mật không bao giờ lộ):** Đạt — lọc trường cấm ERP (`priceCny`, `rmb`, `orderLedger`, `tk131`, `tk331`, `noteNoiBo`), che SĐT/token, bọc `<ngu_canh_khach_khong_tin_cay>` không nâng thành chứng cứ.

## Danh sách tệp sửa
- `core/ai-live-v2-helper.js` (mới, `<= 225` dòng)
- `core/ai-live-bridge.js` (`<= 255` dòng)
- `core/quyen-agent-loop.js` (`<= 268` dòng)
- `services/webchat-demo/neural-wiring.js` (đúng `199` dòng)
- `test/core/ai-live-v2-ndjson-063.test.mjs` (mới)
- `docs/ROADMAP.md`, `docs/wiki/{nao-ai,tien-do,an-toan,log}.md`
