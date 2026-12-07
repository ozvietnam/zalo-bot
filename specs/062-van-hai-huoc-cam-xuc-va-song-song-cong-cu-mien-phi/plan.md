# Plan Spec 062

## Lý do thêm tệp ngoài cấu trúc gốc
- `core/quyen-wit.js` (`<= 155` dòng): đóng gói bộ dò cảm xúc `0-LLM`, van điều tiết hài hước `computeWitLevel`, kho `QUYEN_WIT_BANK` chống lặp `10` lượt, và khung phản xạ `< 5 ms` `buildReflexFrame` — giữ `core/receptionist-brain.js` `<= 258` dòng và `services/webchat-demo/neural-wiring.js` đúng `199` dòng.
- `core/quyen-parallel-tools.js` (`<= 120` dòng): tách xử lý thực thi `Promise.all` công cụ `mien_phi` (kèm chốt chặn `cam`/`tinh_diem`/`forbidTraThue`, singleflight trong batch và `prewarmSpeculativeFreeTools`) khỏi `core/quyen-agent-loop.js` để giữ nguyên trần `<= 268` dòng theo Điều VI.
- `test/core/quyen-wit-parallel-062.test.mjs`: bộ kiểm thử TDD cho `Affect-Gated Wit`, `buildReflexFrame`, thực thi song song `Promise.all` & đón đầu an toàn `speculativeFreeTools`.

## Danh sách tệp sửa
- `core/quyen-wit.js` (mới, `<= 155` dòng)
- `core/quyen-parallel-tools.js` (mới, `<= 120` dòng)
- `core/quyen-agent-loop.js` (`<= 268` dòng)
- `core/receptionist-brain.js` (`<= 258` dòng)
- `services/webchat-demo/neural-wiring.js` (đúng `199` dòng)
- `test/core/quyen-wit-parallel-062.test.mjs` (mới)
- `docs/ROADMAP.md`, `docs/wiki/{nao-ai,tien-do,an-toan,log}.md`
