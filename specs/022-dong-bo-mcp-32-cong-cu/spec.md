# Spec 022: Đồng bộ 32 công cụ MCP Cổng OZ mới nâng cấp & xử lý `XNK-23` / `hotline` trên Lễ tân

## Mục tiêu
Đồng bộ kho `zalo-bot` với bản nâng cấp ngày 05/12/2026 trên Cổng MCP `oz-gateway 0.1.0` (`https://mcp.uythacnhapkhau.com/mcp`, tăng từ 28 lên 32 công cụ) và xử lý 2 điểm lọt phát hiện khi đo thực địa `probe-live-021`:

1. **Đồng bộ 4 công cụ `diem: 0` mới (`core/quyen-tool-policy.js`):** đưa `hoi_phap_luat`, `tra_cap_ma_de_nham`, `tra_truong_khai_chuong`, `nhan_dien_thuong_hieu` vào nhóm `MIEN_PHI` (tổng `32` công cụ), ghim `hoi_phap_luat` + `tra_cap_ma_de_nham` vào `LEGAL_STICKY`, mở rộng `LEGAL_TOOL_RE`.
2. **Giải `$ref` nội bộ & fallback đầy đủ khuôn dữ liệu mới (`core/quyen-tool-policy.js`):**
   - `sanitizeGeminiSchema` giải `$ref` nội bộ (`#/properties/...`, ví dụ `soan_ho_so_giai_trinh.maHaiQuan`).
   - `buildSafeFallbackFromTraces` đọc được `d.items` (`tra_hieu_luc_van_ban`, `tra_tien_le`), `d.entries` (`tra_cap_ma_de_nham`, `correctHs[0]`), `trangThaiHieuLuc` / `biThayTheBoi`, và kết quả `hoi_phap_luat` (`dieuKhoanNguonA` / `tomTatNhap`).
3. **Khớp thực địa `XNK-23` & `ZALO-R5-04` (`packs/cskh/router.js`, `core/receptionist-brain.js`):**
   - `classifySpecialXnk`: đưa câu hỏi quy đổi `VND -> RMB` (dù đi kèm `"nhập ủy thác"`) vào nhánh `'legal'` để không bị cướp sang mẫu `chot-uy-thac`, đi thẳng về não Lễ tân kèm thẻ tri thức `XNK-23`.
   - `createReceptionistBrain`: đưa `Hotline chính thức OZ Việt Nam: ${effectiveHotline}` vào prompt ngữ cảnh của `askGemini` để câu hỏi xin số hotline luôn trả đúng số cấu hình (`0972 433 318`).

## Ràng buộc Hiến pháp
- 0 dependency mới, chỉ `core/gate.js` gửi tin, mọi tệp mã nguồn sửa `< 300` dòng (`quyen-tool-policy.js < 230`, `packs/cskh/router.js < 220`, `receptionist-brain.js < 300`).
