# Plan Spec 060

## Lý do thêm tệp ngoài cấu trúc gốc
- `core/quyen-soul.js` (< 160 dòng): tập trung phần hồn Bé Quyên, bộ dò/áp xưng hô bền `xungHoKhach`, `cskhFactNote`, `humanizeOfflineKbReply`, và cầu nối `callLlm2Agent` để giữ nguyên trần dòng cứng trên `core/receptionist-brain.js` (`<= 258`), `core/quyen-agent-loop.js` (`<= 268`), `core/quyen-persona.js` (`< 130`) và `services/webchat-demo/neural-wiring.js` (`=== 199`).
- `test/core/quyen-soul-060.test.mjs`: kiểm thử TDD cho 6 nhóm yêu cầu Spec 060, bao gồm hồi quy chuỗi thực chiến phiên `...2478` và kiểm trần dòng/vệ sinh bảo mật.

## Danh sách tệp sửa
- `core/quyen-soul.js` (mới, < 160 dòng)
- `core/quyen-persona.js` (< 130 dòng)
- `packs/hs/llm2.js`
- `core/receptionist-brain.js` (`<= 258` dòng)
- `core/quyen-agent-loop.js` (`<= 268` dòng)
- `services/webchat-demo/neural-wiring.js` (đúng `199` dòng)
- `packs/cskh/neural-hook.js`
- `core/webchat-gateway.js` (< 300 dòng)
- `services/webchat-demo/server.js` (< 300 dòng)
- `services/omnichannel/server.js` (`<= 295` dòng)
- `packs/cskh/router.js` (`<= 218` dòng)
- `packs/cskh/index.js` (`<= 260` dòng)
- `packs/hs/ky-luat-hoi.js` (`299` dòng)
- `packs/hs/dang-tra.js`
- `scripts/qa-that.mjs`, `scripts/nghiem-thu-cong-that.mjs`
- `public/webchat/landing.html`
- `test/core/quyen-soul-060.test.mjs` (mới)
- `docs/ROADMAP.md`, `docs/wiki/{nao-ai,tien-do,an-toan,log}.md`
