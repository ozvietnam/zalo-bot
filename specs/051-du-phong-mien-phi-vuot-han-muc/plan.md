# Kế hoạch Triển khai Spec 051 (`051-du-phong-mien-phi-vuot-han-muc`)

1. **`packs/hs/vuot-han-muc.js` (`68` dòng `< 90`, `0-dep`):** Xuất `CAU_VUOT_HAN_MUC`, `laVuotHanMuc`, `lamSachTuKhoaTimHs`, `traDuPhongVuotHanMuc`.
2. **Nối vào `packs/hs/packages.js:3,367` (`729` dòng), `packs/hs/render.js:3,203` (`614` dòng) & `core/quyen-tool-policy.js:24` (`229` dòng):** Tự chuyển `phan_loai_hs` lỗi `VUOT_HAN_MUC` sang `tim_ma_hs` + `tra_thue` và khóa rò `"cho khoá này"` / `VUOT_HAN_MUC`.
3. **TDD & đồng bộ tài liệu:** Thêm `test/core/vuot-han-muc-051.test.mjs`, cập nhật `docs/ROADMAP.md`, `docs/wiki/{tien-do,log,an-toan}.md`; chạy xanh `npm test`, `npm run eval`, `qa-that --mock`, `kiem-wiki.mjs --nghiem`, `radar-check.mjs`, kiểm toán độc lập `oz-pr-auditor` và chứng minh trực tiếp trên `letan-web.uythacnhapkhau.com`.
