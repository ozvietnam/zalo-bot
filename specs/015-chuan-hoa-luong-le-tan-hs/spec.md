# Spec 015: Chuẩn hóa Luồng Lễ tân — Hải quan & Cổng Nghiệm thu Thực địa

- **Nhánh:** `015-chuan-hoa-luong-le-tan-hs` (gốc `main` `19882be`)
- **Ngày lập:** 2026-12-04
- **Phạm vi:** Lỗi thực địa khi CEO kiểm tra câu `"phân loại hs code động cơ điện 1 chiều 24 v, 2.2w"` trên `letan-web.uythacnhapkhau.com`.

## 1. Bốn nguyên nhân gốc đã đo trên Cổng thật

1. **Rò mã ứng viên khi `CAN_DU_KIEN` (`packs/hs/packages.js`):** `pickHs(r)` rơi xuống `JSON.stringify(d).match(/(hsCode|maHs|maDeXuat|hs)\s*:\s*"(\d{8})"/)` và bốc nhầm `candidates.precedentCodes[0]` (`85013160` — động cơ cho xe Chương 87), kéo theo tự gọi `tra_thue` và `tra_thu_tuc_nhap_khau` trên mã sai dù Cổng đang dừng ở phân nhóm 6 số `850110` (`trangThai: 'CAN_DU_KIEN'`).
2. **Hỏi lại thông số đã có & sai vật lý DC (`packs/hs/render.js`, `core/receptionist-brain.js`):** Câu hỏi thô `TRUONG_KHAI` từ Cổng hỏi lặp công suất (`2.2W` đã nêu), tốc độ quay và hỏi `1 pha / 3 pha` cho động cơ **một chiều (DC)**, trong khi bỏ quên câu hỏi phân nhánh **công dụng thực tế** (`84.15..85.16` vs công nghiệp) đang nằm ở `conditions[status=UNKNOWN]`.
3. **Mất căn cứ pháp lý khi gõ `"chi tiết"` ở nhánh `CAN_DU_KIEN` (`packs/hs/packages.js`, `packs/hs/flow-turn.js`):** Không lưu `ctx.session.chiTiet` và `nguon` khi chưa chốt 8 số khiến lượt gõ `"chi tiết"` sau đó không mở được căn cứ (`85/2026/TT-BTC`).
4. **Thiếu cổng nghiệm thu bắt buộc chạy Cổng OZ thật + Gemini thật:** Toàn bộ `eval` / `qa-that --mock` trước đây dùng Cổng giả nên lọt lỗi thực địa khi đưa ra `livesite`.
5. **Lỗi L1 tại kho `ozvietnam/hs-code-api` (báo riêng qua GitHub Issue, KHÔNG sửa ở đây):**
   - `queryUnderstanding` làm rụng `2.2w` thành `"Động cơ điện một chiều 24V"`.
   - `lib/engine-loop.js:2232` nhảy nhầm sang `8501.31.70` (`<= 750W` thiếu cận dưới `> 37.5W`) khi truyền `thongSo: { "Công suất": "2.2W" }` (đo thật `maLuot: 2420f430-f2e6-4fe6-992a-f367b19e4d08`). Do đó `zalo-bot` giữ nguyên hợp đồng gọi `phan_loai_hs` và xử lý chuẩn hóa tại biên lễ tân.

## 2. Yêu cầu chuẩn hóa

- **SC-015-1:** Mô-đun `rutHoSoThuocTinh` trích xuất đủ công suất (`W`/`kW`/`HP`), điện áp (`V`), dòng điện (`DC`/`AC`), số pha (`KHONG_AP_DUNG` cho DC), vòng/phút (`rpm`) từ lời khách + hồ sơ mạch.
- **SC-015-2:** Máy trạng thái `pickHs` + `PACKAGES[0].xong` khóa tuyệt đối mã 8 số ở trạng thái `CAN_DU_KIEN` / `NEED_FACTS` / `THIEU_DU_KIEN`, không rò `candidates`/`precedentCodes`/`dossier`, và không gọi `tra_thue`/`tra_thu_tuc_nhap_khau` trên mã chưa chốt.
- **SC-015-3:** Cổng duyệt câu hỏi `locCauHoiCong` lọc câu hỏi trùng thông số đã nêu hoặc vô nghĩa vật lý (số pha trên DC), giữ câu phân nhánh (`PHAN_BIET_NHOM`, `PHAN_NHOM_6`, `DONG_8`) và bổ sung câu hỏi công dụng có căn cứ từ `conditions[UNKNOWN]`.
- **SC-015-4:** Giao diện WebChat rút gọn khối `CAN_DU_KIEN` `<= 10` dòng, giữ đủ 3 câu hỏi đã lọc và hỗ trợ lệnh `"chi tiết"` mở căn cứ pháp lý thật của lượt (`st.session.chiTiet.nguon` qua `chanBia`).
- **SC-015-5:** Có script nghiệm thu thực địa `scripts/nghiem-thu-cong-that.mjs` (`npm run qa:cong-that`) chạy qua `createWebchatDemoApp` nối **Cổng OZ thật + Gemini thật** với 5 kịch bản bắt buộc (động cơ DC 24V 2.2W khóa `8501.10`, bổ sung công dụng vòng 2, máy xay sinh tố `8509.40.00`, tri thức `C/O mẫu E` không tra HS nhầm, và bàn giao `human` im 100%).
