# Kế hoạch triển khai Spec 015

## Nguyên tắc kiến trúc
- Không thêm dependency runtime (`package.json` giữ 0 dependencies).
- Không sửa `server.js`, `core/gate.js`, `core/gate-decide.js`, hay dữ liệu `hs-code-api`.
- Giữ mô-đun mới nhỏ gọn (`< 200` dòng mỗi tệp), mọi thay đổi dòng ở `packs/hs/packages.js` và `packs/hs/render.js` phải cập nhật đúng `wc -l` trong `docs/wiki/an-toan.md`.

## Cấu trúc tệp
| Tệp | Vai trò | Giới hạn dòng |
|---|---|---|
| `packs/hs/ho-so-thuoc-tinh.js` | Trích xuất thông số kỹ thuật có cấu trúc `rutHoSoThuocTinh` | < 100 |
| `packs/hs/cong-duyet-cau-hoi.js` | Cổng duyệt câu hỏi ra `locCauHoiCong` | < 100 |
| `packs/hs/packages.js` | Khóa `pickHs` / `CAN_DU_KIEN` + lưu `ctx.session.chiTiet` | cập nhật `an-toan.md` |
| `packs/hs/flow-turn.js` | Đọc `st.session?.chiTiet?.nguon` trong `chanBia` | < 100 |
| `packs/hs/render.js` | Nối `locCauHoiCong` trong `renderClassify` | cập nhật `an-toan.md` |
| `core/receptionist-brain.js` | Rút gọn khung WebChat `formatWebchatText` `<= 10` dòng | < 210 |
| `scripts/nghiem-thu-cong-that.mjs` | Cổng nghiệm thu thực địa 5 ca (Cổng thật + Gemini thật) | < 150 |
| `test/core/luong-le-tan-hs.test.mjs` | Bộ kiểm thử 4 ca (unit + E2E WebChat) | < 250 |
