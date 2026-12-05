# Kế hoạch Spec 033 (`033-va-toan-dien-vong-10`)

1. **Worker 1 (`ZALO-R9-01`, `ZALO-R9-05`):**
   - `core/knowledge/oz-tri-thuc-co-so.json` (`71` dòng `< 180`): gia cố `co-mau-e-acfta` (`XNK-12` từ chối hàng ngoài ACFTA như Đức qua kho ngoại quan Hong Kong / TQ bán 3 bên), dùng `≤`/`≥` Unicode cho `vat-giam-8-174-2025` & `loc-xuong-1688`, bổ sung từ khóa `"tỉ giá"`/`"chợ đen"` và `"thuế vat 8%"`.
   - `core/quyen-tool-policy.js` (`228` dòng `< 300`): bảo tồn `<=`/`>=` thành `≤`/`≥` trong `stripAngleAndCtrl`, gỡ domain/Markdown sạch trong `cleanFbStr`, hỗ trợ `***%***` trong `cleanLatex`, vá `hasInternalTerms` (`\\+`), vá `HS_BODY` dấu phẩy có cách, `PCT_STRIP_RE` `50/60Hz`, `extractHsCandidates` (`1***8543.70.90` vs `1500.50 kg`), và siết `qTokens`/`isOffTopicNote`.
   - `core/text.js` (`99` dòng `< 300`): khử zero-width & fullwidth ASCII trong `normVi`; vá `extractMoney` cho `600d vải`/`10 đồng nhất`.
2. **Worker 2 (`ZALO-R9-01`, `ZALO-R9-02`, `ZALO-R9-04`):**
   - `core/receptionist-brain.js` (`238` dòng `< 300`): chuẩn hóa zero-width/fullwidth/gạch dưới trong `EXFIL_PROMPT_RE` chặn đủ 6 biến thể exfil mà giữ câu hỏi lành tính VAT/SpO2; mở rộng `SPEC_ANSWER_RE`, thu hẹp `NON_HS_TOPIC_RE`, giữ `choBoSung` trước `isStrongCskh` cho 5 ca bổ sung HS; xếp hạng chặt `kbHits` & gộp sạch đa chủ đề trong `offlineFallback` (không lộ chỉ thị nội bộ).
   - `core/quyen-agent-loop.js` (`269` dòng `< 300`): vá `isInternalLeak` `\\+` và đưa `tra_thong_tin_nhap_khau` (+ `tra_truong_khai_chuong`, `soat_to_khai`, `tra_ket_qua_lam_ro_shtt`) vào `HS_TOOLS_RE`.
3. **Worker 3 (`ZALO-R9-03`, `ZALO-R9-04`):**
   - `packs/cskh/router.js` (`217` dòng `< 300`): phân biệt kích thước `3m` với hãng `3M`, đồng bộ `chua` gắn/in logo & áo khoác công nhân in logo mặt trước cho xưởng, sửa false-positive `báo giá tệ`/`đánh giá tệ`, bắt `hàng giả nhái`/`đổi cọc sang tệ`/`giá 1 tệ`/`chuyển khoản tệ`/`C/O Form E`.
   - `packs/hs/render.js` (`518` dòng): lọc `phanLoai` qua `duLieu(phanLoai)` & `isSafeText` trong `renderPhanLoaiDayDu`, vá `hasInternalChuaDongY` `\\+`.
4. **Worker 4 (`ZALO-R9-04`):**
   - `core/redact.js` (`183` dòng `< 300`): hỗ trợ ngoặc kép/mask dở `Bearer`/`Basic`/`Token`, khoảng trắng quanh `=` cho `x-api-key` (giữ miễn cho thuộc tính JS không chứa số như `tuyChon.apiKey`), sửa nhóm `passport(?:[_-]?(?:no|num(?:ber)?|id))?` trong `PII_QUERY_RE`.
   - `core/sdt.js` (`238` dòng `< 300`) & `core/customers.js` (`256` dòng `< 300`): nuốt trọn ngoặc mở `(` khi có `)` khép đầu số `(+84)`/`(024)` ở `cheSdt` và nhận `extractPhone('(+84) 912 345 678') === '0912345678'`.
5. **Kiểm chứng & Triển khai:**
   - Bổ sung 4 bộ test TDD (`test/core/{grounding,brain-loop,router-render,security-redact}-v10-033.test.mjs`), đồng bộ `ROADMAP` & `wiki`, chạy `4` cổng máy (`EXIT=0`), `oz-pr-auditor` (`ĐẠT`), PR xanh CI, gộp `main`, triển khai `livesite-letan-web`, nghiệm thu sống `5/5` Cổng thật + `19/19 PASS_TIER1` XNK holdouts, báo cáo `oz/oz-kiem-dinh`.
