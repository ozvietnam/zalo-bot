# Tasks 066: Checklist triển khai & kiểm chứng

- [x] Viết bộ test Đỏ `test/core/qa-ca58-066.test.mjs` cho 2 P1 + 2 P2 + 2 P3 và xác nhận fail.
- [x] Vá `[ZALO-065-P1-01]` xoá triệt để BVDLCN (`store`, `handoff-hoso`, `attribution-store`, `long-term-memory`, `khach-api-adapter`, `webhook`, `neural-wiring`, `omnichannel/server`).
- [x] Vá `[ZALO-065-P1-02]` chặn liên kết chéo & rò trí nhớ 2 năm qua SĐT chưa xác thực (`identity-stitch.js`).
- [x] Vá `[ZALO-065-P2-01]` câu lịch sự ngắn thoát `hs_lookup` & lọc RMB/CNY/NDT khỏi chuỗi gửi `oz-khach-api`.
- [x] Vá `[ZALO-064-P2-02]` `OZ StateGraph` trả đủ MFN + C/O Form E + VAT khi hỏi tiếp về thuế.
- [x] Vá `[ZALO-065-P3-01/02]` lỗi dấu `:`, `..`, `void connectStream()`, bình luận dòng & cập nhật wiki.
- [x] Đồng bộ tài liệu & chuẩn bị chạy toàn bộ cổng `qa-ca58-066.test.mjs`, `npm test`, `npm run eval`, `node scripts/kiem-wiki.mjs --nghiem` + kiểm toán `oz-pr-auditor`.
