# Danh sách việc Spec 020 (`020-on-dinh-agent-vong-5`)

- [x] `T2001` Viết test TDD đỏ tại `test/core/bao-mat-kiem-dinh-020.test.mjs` khóa: chặn `49070060`/`84798950`/`85044020`/`Loại khác` trong `buildSafeFallbackFromTraces`; không cắt gãy ngày `"từ 0"` và không ghép note SHTT OEM khi thiếu từ khóa trùng `>= 2`; kiểm thứ tự mô hình dự phòng `gemini-3.5-flash` trước `gemini-flash-lite-latest`; cảnh báo `tim_ma_hs` không dấu + khóa `tim_ma_hs` sau 2 lần gọi + vòng cuối tổng hợp không `tools`.
- [x] `T2002` Cài đặt cải tiến tại `core/quyen-tool-policy.js` (`< 230` dòng), `core/quyen-agent-loop.js` (`< 270` dòng) và `services/webchat-demo/neural-wiring.js` cho xanh `100%` test mới lẫn test cũ.
- [x] `T2003` Cập nhật `docs/ROADMAP.md`, `docs/wiki/tien-do.md`, `docs/wiki/log.md` khớp số dòng mã nguồn mới và chạy trọn 4 cổng máy (`kiem-wiki --nghiem`, `npm test`, `npm run eval`, `qa-that --mock`) + kiểm toán độc lập `oz-pr-auditor`.
- [ ] `T2004` Mở PR, chờ CI xanh, gộp vào `main`, triển khai `livesite-letan-web`, chạy `nghiem-thu-cong-that.mjs` (`5/5`) + xác minh thực địa `typo_may_rua_mat` `3/3` ĐẠT trước khi báo cáo `oz/oz-kiem-dinh`.
