# Kế hoạch triển khai Spec 022 (`022-dong-bo-mcp-32-cong-cu`)

1. **TDD Đỏ trước:** Tạo `test/core/mcp-sync-022.test.mjs` kiểm chứng `32` công cụ (`16` miễn phí mới + `8` cấm + `8` tính điểm), `$ref` trong `sanitizeGeminiSchema`, `buildSafeFallbackFromTraces` cho `tra_hieu_luc_van_ban` (`items`/`trangThaiHieuLuc`/`biThayTheBoi`), `tra_cap_ma_de_nham` (`entries`/`correctHs`), `hoi_phap_luat` (`tomTatNhap`), định tuyến `XNK-23` không rẽ sang `chot-uy-thac`, và prompt `askGemini` có `HOTLINE` cấu hình; cập nhật `test/core/quyen-agent-loop.test.mjs` lên `32` công cụ.
2. **Sửa mã nguồn gọn dưới trần:**
   - `core/quyen-tool-policy.js` (`< 230` dòng)
   - `packs/cskh/router.js` (`< 220` dòng)
   - `core/receptionist-brain.js` (`< 300` dòng)
3. **Xác minh & Wiki:** Chạy 4 cổng máy (`kiem-wiki --nghiem`, `npm test`, `npm run eval`, `qa-that --mock`), kiểm toán độc lập `oz-pr-auditor`, đẩy PR xanh CI, gộp `main`, triển khai `livesite-letan-web` và xác minh `5/5` Cổng thật + `18/18` `probe-live` HTTPS + kiểm tra lại MCP 32 công cụ trước khi báo `oz/oz-kiem-dinh` và anh Thắng.
