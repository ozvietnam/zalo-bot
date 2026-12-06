# Đặc tả 051 — Dự phòng tra cứu miễn phí & che lỗi nội bộ khi `VUOT_HAN_MUC`

## Bối cảnh
Khi chạy kiểm thử sống trên `letan-web.uythacnhapkhau.com`, khóa dịch vụ dùng chung `OZ_MCP_TOKEN` (`OZ93408B0C725E`) chạm trần `300/300` lượt ngày nên `phan_loai_hs` và `tra_thu_tuc_nhap_khau` trả lỗi `VUOT_HAN_MUC` kèm câu gốc `"Đã dùng hết 300 lượt hôm nay cho khoá này..."` (lộ nội dung vận hành khóa nội bộ — Điều IX Hiến pháp), dù các công cụ miễn phí `tim_ma_hs` và `tra_thue` vẫn hoạt động bình thường (`172–340ms`).

## Yêu cầu
1. Bảo toàn `0` dependency, không đổi độ dài ghim của `packs/hs/render.js` (`614` dòng), `packs/hs/packages.js` (`729` dòng), `core/quyen-tool-policy.js` (`229` dòng); mô-đun mới `packs/hs/vuot-han-muc.js` dưới `90` dòng (Điều VI).
2. Che sạch lỗi `VUOT_HAN_MUC` / `"cho khoá này"` ở cả `renderError` (`packs/hs/render.js:203`) và `INTERNAL_TERMS_RE` (`core/quyen-tool-policy.js:24`).
3. Khi `phan_loai_hs` chạm `VUOT_HAN_MUC`, `packs/hs/packages.js:367` gọi `traDuPhongVuotHanMuc` (`packs/hs/vuot-han-muc.js:27`) tự rút gọn từ khóa qua `lamSachTuKhoaTimHs`, tra `tim_ma_hs` (`0` điểm) + `tra_thue` (`0` điểm), cập nhật `ctx.session.last.maHs` và trả mã HS + biểu thuế tham khảo trực tiếp từ Cổng OZ (vẫn giữ cảnh báo tham khảo, không bịa số — Điều III & VIII).
