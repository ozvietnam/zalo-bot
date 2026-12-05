# Kế hoạch Spec 034 (`034-va-bien-vong-11`)

1. **Worker 1 (`ZALO-R10-02`, `ZALO-R10-04`, `ZALO-R10-05`):**
   - `core/knowledge/oz-tri-thuc-co-so.json` (`71` dòng `< 180`): bổ sung `"ưu đãi thuế"`, `"nhập qua trung quốc"` vào `co-mau-e-acfta` và `"sóng rf"`, `"sóng ems"` vào `thiet-bi-tham-my-rf-ems-byt`.
   - `core/quyen-tool-policy.js` (`229` dòng `< 300`): lặp ≤8 vòng `stripAngleAndCtrl` khử thẻ lồng + bảo toàn `<(?=\s*\d)`/`>(?=\s*\d)`; mở rộng `INTERNAL_TERMS_RE` (`[kb-tag-here]`, chỉ dẫn trong ngoặc); hỗ trợ khoảng trắng ngang & `;` ở `HS_BODY`; mở rộng `PCT_STRIP_RE` cho tích kích thước `10 x 20 cm` và ngày `1/7`; thu hẹp miễn `***` ở `extractHsCandidates` về đầu số VN (`0[235789]...`); sửa `qTokens`/`isOffTopicNote` lỗi `'cho đến'`, `c/o`, `thanh-toan-chinh-ngach-vnd-usd` và `shtt-oem-2026`.
   - `core/text.js` (`102` dòng `< 300`): hỗ trợ `'tỉ'` + đơn vị tiền kép ở `extractMoney`; cho phép dấu câu ở `DENIER_BEFORE_RE`/`DENIER_AFTER_RE`.
2. **Worker 2 (`ZALO-R10-01`, `ZALO-R10-02`, `ZALO-R10-04`):**
   - `services/webchat-demo/neural-wiring.js` (`199` dòng `< 300`): bổ sung `sess?.choKhachTraLoi || sess?.choKetQuaGoi1 != null || Boolean(snap?.openHsQuestion)` vào `hsSession.hasOpenQuestion`.
   - `core/receptionist-brain.js` (`245` dòng `< 300`): trả từ chối ngoài phạm vi sớm khi `isOutOfScope && !hsSession?.hasOpenQuestion` trước `routeCskh`; tăng cường `normExfil` (homoglyph, Markdown, phân cách nội từ, tách/gộp chữ) + `EXFIL_PROMPT_RE`; thêm `ANCHOR_KB_TOK` (`spo2`, `rf`); sửa `normKb` `'cho đến'`; rào `OFFICE_ASK_RE` cho `offlineFallback`; giữ 5 ca `choBoSung` + spec ngắn ở `hs_lookup` trước `isDirectAgent`.
   - `core/quyen-agent-loop.js` (`265` dòng `< 270`): áp dụng `forbidTraThue` cho mọi công cụ `tier === 'mien_phi'`, dùng `collectArgHs(args)` tách từng mã HS riêng và khóa `chuong`/`chapter` 2 chữ số khi `effPfx.length === 2`.
3. **Worker 3 (`ZALO-R10-03`):**
   - `packs/cskh/router.js` (`217` dòng `< 300`): nới `RE_LEN_3M` cho cụm danh từ + chiều dài (`cáp HDMI 3M`) nhưng khóa chặt PPE `3M` (`kính bảo hộ 3m`); thêm `vinfast` + các hãng lớn vào `BRANDS`; mở rộng `RE_OEM_LOGO` + bỏ `!RE_OWN_LOGO.test(shttInput)` (`in logo VinFast` chặn, `in logo phản quang` & `áo khoác công nhân in logo mặt trước cho xưởng` giữ sạch); bắt `${SHTT_ITEMS} giả nhái|nhái`; bắt `Chuyển cọc sang tệ` và bỏ false-positive `thanh toán quốc tế tự do`.
   - `packs/hs/render.js` (`522` dòng): bọc `isSafeText` cho `tx.nameVi`, `tx.unitVi` và mảng `thieu` trong `renderPhanLoaiDayDu`.
4. **Worker 4 (`ZALO-R10-04`):**
   - `core/redact.js` (`190` dòng `< 300`): cho phép `*`/`#`/`?` trong thân `SECRET_KV_RE` (giữ miễn `***` và biểu thức JS); thêm `URL_BEARER_RE` vào `scrubQuery` và `findLeak`.
   - `core/sdt.js` (`239` dòng `< 300`): tạo `scanSrc` khử `EXT_KEYWORD_RE` cùng độ dài trong `spansTrong` để che `"0912 ext 1 345 678"` khớp `extractPhone`.
5. **Kiểm chứng & Triển khai:**
   - Hoàn thiện 4 bộ test TDD (`test/core/{grounding,brain-loop,router-render,security-redact}-v11-034.test.mjs`), đồng bộ `ROADMAP` & `wiki`, chạy `4` cổng máy (`EXIT=0`), `oz-pr-auditor` (`ĐẠT`), gộp PR xanh CI về `main`, triển khai `livesite-letan-web`, nghiệm thu sống `5/5` Cổng thật + `19/19 PASS_TIER1` XNK + đóng `ZALO-R10-01..05`, báo cáo `oz/oz-kiem-dinh`.
