# Danh sách việc Spec 015

- [x] `T1501` Thêm `packs/hs/ho-so-thuoc-tinh.js` (`rutHoSoThuocTinh`) bóc công suất W/kW/HP, điện áp V, dòng điện DC/AC, số pha, vòng/phút.
- [x] `T1502` Thêm `packs/hs/cong-duyet-cau-hoi.js` (`locCauHoiCong`) lọc câu hỏi trùng/vô nghĩa vật lý và bổ sung câu công dụng thực tế từ `conditions[UNKNOWN]`.
- [x] `T1503` Khóa ranh giới `CAN_DU_KIEN` trong `packs/hs/packages.js` (`pickHs`, `PACKAGES[0].xong`, lưu `ctx.session.chiTiet`), nối `st.session?.chiTiet?.nguon` ở `packs/hs/flow-turn.js`, nối `locCauHoiCong` ở `packs/hs/render.js`, rút gọn `formatWebchatText` ở `core/receptionist-brain.js`.
- [x] `T1504` Tạo bộ kiểm thử `test/core/luong-le-tan-hs.test.mjs` (`015-1`..`015-4`) và cổng nghiệm thu thực địa `scripts/nghiem-thu-cong-that.mjs` (`npm run qa:cong-that`).
- [x] `T1505` Cập nhật `docs/ROADMAP.md`, `docs/wiki/{an-toan,kien-truc,tien-do,trien-khai-van-hanh,log}.md`, chạy đủ 4 cổng máy + kiểm toán chéo + mở GitHub Issue báo 2 lỗi L1 trên `ozvietnam/hs-code-api`.
