# Plan Spec 065

## Lý do cấu trúc tệp
- `core/long-term-memory.js` (mới, `<= 255` dòng): đóng gói toàn bộ sổ ký ức `>= 2 năm` (`node:sqlite`, `0-dep`), khôi phục phiên đang mở trong `24h`, hồi sinh lạnh từ `oz-khach-api`, và đẩy tóm tắt đa kênh không làm phình `services/webchat-demo/neural-wiring.js` (bắt buộc giữ đúng `199` dòng) hay `core/khach-api-adapter.js` (`267` dòng).
- `test/core/long-term-memory-065.test.mjs` (mới): kiểm thử TDD cho 6 kịch bản (tái hiện vụ ấm tử sa > 2h, khách quay lại sau 745 ngày > 2 năm, đa kênh Zalo/Messenger/AI Live, đồng bộ 2 chiều `oz-khach-api`, chống rác câu chào & giữ `visitorId` trên `widget.js`, xóa BVDLCN & Điều IX).

## Constitution Check
- **Điều I (Một cửa gửi):** Đạt — 0 gọi `.sendText`/`.sendVoice` ngoài `core/gate.js`.
- **Điều II (Người trước máy):** Đạt — giữ nguyên `HUMAN_IDLE_MS = 7_200_000` (2 giờ); `CONTINUITY_WINDOW_MS = 24h` chỉ khôi phục ngữ cảnh hỏi đáp, không chạm trạng thái `human`.
- **Điều III & VIII:** Đạt — chỉ lưu mã HS/dữ kiện có thật, lọc sạch cụm xã giao khỏi mặt hàng, che mờ hoặc không bịa số.
- **Điều IV (Bằng chứng):** Đạt — bám sát audit `erase`, tôn trọng `/xoa-du-lieu` và webhook `XOA_DU_LIEU_BVDLCN`.
- **Điều VI (Đơn giản, 0-dep, < 300 dòng):** Đạt — `0-dep` Node `>= 22.13`, `core/long-term-memory.js <= 255` dòng, giữ `neural-wiring.js === 199` dòng và `core/khach-api-adapter.js === 267` dòng.
- **Điều IX (Bảo mật PII & Bí mật):** Đạt — `cheSdt` + `redact` trước khi ghi và trước khi chèn prompt; không lộ `priceCny`/`tk131`.

## Danh sách tệp thay đổi
- `specs/065-tri-nho-dai-han-2-nam-va-lien-mach-phien/{spec,plan,tasks}.md`
- `core/long-term-memory.js` (mới, `<= 255` dòng)
- `core/memory-summary.js` (sửa `cleanDemandPhrase` + `extractRequests`)
- `core/khach-api-adapter.js` (giữ `267` dòng — nâng timeout `600/250 ms` + `longTermMemory?.eraseConv`)
- `core/ai-live-v2-helper.js` (nối `longTermMemory` cho `ai-live-v1/v2`)
- `core/webchat-security.js` (`Access-Control-Allow-Credentials: true` khi có `Origin` cụ thể)
- `public/webchat/widget.js` (giữ `authTok` + `credentials: 'include'` chống mất `visitorId`)
- `services/webchat-demo/neural-wiring.js` (giữ chính xác `199` dòng — nối `longTermMemory` vào `beforeEngine` & `onTurnDone`)
- `services/omnichannel/server.js`, `services/webchat-demo/server.js`, `core/webhook.js`, `core/personal-bridge-gateway.js` (nối `longTermMemory` & `DATA_DIR` DB bền)
- `test/core/long-term-memory-065.test.mjs` (mới)
- `docs/ROADMAP.md`, `docs/wiki/{du-lieu,nao-ai,an-toan,tien-do,log}.md`
