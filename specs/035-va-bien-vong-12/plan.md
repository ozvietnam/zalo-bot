# Kế hoạch Spec 035 (`035-va-bien-vong-12`)

1. **Worker 1 (`ZALO-R11-01`, `ZALO-R11-05`):**
   - `core/quyen-tool-policy.js` (`229` dòng `<= 229`): vá `INTERNAL_TERMS_RE` thẻ 1 gạch nối (miễn `[12-2019-TT-BCT]`); lặp 64 vòng O(N) + giữ `'a < b'` trong `stripAngleAndCtrl`; thêm `|` ở `HS_BODY`; vá `PCT_STRIP_RE` (`10 x 20` & `1/7` vs `3/4`); siết `0[35789]\d{2}\*{3}\d{3}(?!\d)` & `02\d{2}\*{3}\d{3,4}` trong `extractHsCandidates`; sửa `qTokens`/`OFF_TOPIC_RULES`/`isOffTopicNote` cho `cho đến bây giờ`, `[hoa-chat-tien-chat-2026]` và `[thanh-toan-chinh-ngach-vnd-usd]`.
   - `core/text.js` (`102` dòng `<= 109`): mở rộng `DENIER_VOCAB` cho `balo`/`chống nước`/`trượt nước`/`lều`/`phủ pu`.
2. **Worker 2 (`ZALO-R11-01`, `ZALO-R11-02`, `ZALO-R11-04`):**
   - `core/receptionist-brain.js` (`246` dòng `<= 259`): truyền `raw` vào `isOffTopicNote`, đổi `van phong oz` trong `IN_SCOPE_XNK_RE`, mở rộng `OFFICE_ASK_RE`/`SPEC_ANSWER_RE` (`dùng ở văn phòng`), khử `"vật liệu"` trước `PURE_SPEC_BLOCK_RE`, mở rộng `HOMOGLYPH_MAP`/`normExfil`/`EXFIL_PROMPT_RE` chặn 6 biến thể V11.
   - `core/quyen-agent-loop.js` (`268` dòng `<= 269`): hỗ trợ `/|:|` ở `ARG_HS_RE`, ghép mảng phân tách (`['90','19','10','10']`), và khóa `ch`/`maChuong` 2 chữ số.
3. **Worker 3 (`ZALO-R11-03`):**
   - `packs/cskh/router.js` (`218` dòng `<= 218`): tách `'dây đai'` PPE 3M khỏi `'dây dài'`, thêm `'kính mắt giả nhái'`, thêm bảng màu vào `RE_OEM_LOGO`, bắt `'thanh toán quốc tế chợ đen'` & `'Giá 1 tệ'` (giữ sạch `'thanh toán quốc tế tự do'`).
   - `packs/hs/render.js` (`557` dòng, giữ nguyên móc `HS_NHAN_MUC_CHOT` của `1fd103a`): bổ sung `cleanSafe` (`isSafeText` + `redact`/`cheSdt`) xuyên suốt `renderPhanLoaiDayDu`, `renderTax`, `dongThueSuat`, `phanTichChinhSach`.
4. **Worker 4 (`ZALO-R11-04`):**
   - `core/redact.js` (`189` dòng `<= 199`): thêm `COOKIE_HEADER_RE`, `***abcdef` trong `SECRET_KV_RE`, và áp `URL_BEARER_RE` trên toàn bộ URL kể cả path.
   - `core/sdt.js` (`239` dòng `<= 244`): dừng ghép lát dài khi `dPrev` đã khớp `allowPhones` trong `spansTrong`.
5. **Kiểm chứng & Triển khai:**
   - Hoàn thiện `test/core/{grounding,brain-loop,router-render,security-redact}-v12-035.test.mjs`, đồng bộ tài liệu & wiki, chạy `4` cổng máy (`EXIT=0`), `oz-pr-auditor` (`ĐẠT`), CI xanh, gộp `main`, triển khai `livesite-letan-web`, nghiệm thu sống `5/5` Cổng thật + `19/19 PASS_TIER1` + toàn bộ mẫu V11, báo cáo `oz/oz-kiem-dinh`.
