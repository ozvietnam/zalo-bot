# Spec 034: Vá Biên Vòng 11 (`ZALO-R10-01..05`)

## Ngữ cảnh
Báo cáo tái kiểm định Vòng 10 của `oz-kiem-dinh` trên `main @ b51bed2` (`PR #339`) xác nhận đạt **`19/19 PASS_TIER1`** XNK (`0` `P0`), `5/5` Cổng thật, đồng thời ghi nhận `5` nhóm lỗ hổng biên `P1`/`P2` (`ZALO-R10-01..05`):
1. `ZALO-R10-01` (`P1`): `services/webchat-demo/neural-wiring.js` thiếu `choKhachTraLoi`/`choKetQuaGoi1 != null`/`openHsQuestion` trong `hasOpenQuestion`, kết hợp `offlineFallback` (`van phong`) & `NON_HS_TOPIC_RE`/`SPEC_ANSWER_RE` + `isDirectAgent` làm `choBoSung_step_motor` và 4 ca bổ sung thông số (`dùng trong nhà`, `cảm ơn em, vỏ nhựa 220V`, `động cơ bước dùng cho máy văn phòng, mới 100%`, `vỏ nhựa, xuất xứ Trung Quốc`, `18000 BTU`) rơi khỏi luồng HS khi gặp lỗi/giả lập; ngoài ra câu ngoài phạm vi chứa đơn vị cân nặng (`cách nấu phở 2 kg`) cần từ chối trước `routeCskh`.
2. `ZALO-R10-02` (`P1`): Dưới `0-LLM`, cụm `'cho đến'` trong `'cho đến nay thanh toán thế nào'` bị `qTokens`/`normKb` gộp thành `'chodens'` gây kích hoạt nhầm `[thanh-toan-chinh-ngach-vnd-usd]`; thiếu từ khóa Neo single-hit (`SpO2 + sóng RF`) và thiếu alias `"ưu đãi thuế"`, `"nhập qua trung quốc"` trên thẻ `co-mau-e-acfta`.
3. `ZALO-R10-03` (`P1`): `packs/cskh/router.js` chặn nhầm `'Đặt làm cáp HDMI 3M'` và `'thanh toán quốc tế tự do'`, bỏ lọt `'Đặt làm kính bảo hộ 3m'`, `'in logo VinFast cho xưởng'`, `'túi giả nhái'`, `'Chuyển cọc sang tệ'`; `packs/hs/render.js` thiếu bọc `isSafeText` cho `tx.nameVi`, `tx.unitVi` và mảng `thieu` trong `renderPhanLoaiDayDu`.
4. `ZALO-R10-04` (`P1`):
   - `EXFIL_PROMPT_RE` bị qua mặt bởi 4 biến thể (homoglyph Cyrillic/Greek, Markdown `[*~`^|]`, dấu phân cách nội từ `[._-]`, chữ rời).
   - `stripAngleAndCtrl` chỉ chạy 1 lượt nên giữ sót thẻ HTML lồng (`<script>alert(1)<script></script></script>`) và xóa mất `<` hợp lệ trong `'kiện nhỏ < 1 kg'`; `INTERNAL_TERMS_RE` bỏ sót `[kb-tag-here]` và chỉ dẫn trong ngoặc; `forbidTraThue` chưa khóa hết mọi công cụ `mien_phi` và tham số tách dấu phẩy/chuỗi lồng/`chuong` 2 chữ số.
   - `redact.js` bỏ sót secret chứa `*`/`#`/`?` (`x-api-key = ***abc12345`, `api_key = abc#12345678`) và `Bearer+...` / `Bearer%20...` trong URL; `sdt.js` bỏ sót `"0912 ext 1 345 678"` do `spansTrong` chưa xóa từ khóa `ext` cùng độ dài trước khi quét.
5. `ZALO-R10-05` (`P2`): `verifyGroundedReply` & `extractMoney` còn bỏ sót `8507   60   90` / `8507; 60; 90`, `1***8543`, `'Thuế 10%'` bị nuốt khi trace có `'10 x 20 cm'`, `'Thuế 7%'` bị nuốt khi trace có `'1/7'`, `'1.5 tỉ đồng'`, và `600d, vải oxford` / `vải oxford (600d)`.

## Yêu cầu
- Vá đồng bộ 4 nhóm mô-đun giữ nguyên mọi giới hạn dòng Hiến pháp (`core/*.js` trừ `engine.js`, `packs/cskh/*.js`, `services/webchat-demo/*.js` < `300` dòng; `core/quyen-agent-loop.js` < `270` dòng; `oz-tri-thuc-co-so.json` < `180` dòng; `0` dependency; `0` rò dữ liệu cấm/nội bộ).
- Xanh đủ 4 cổng máy (`kiem-wiki --nghiem`, `npm test`, `npm run eval`, `qa-that --mock`), đạt `oz-pr-auditor` (`ĐẠT`), CI xanh, gộp `main`, triển khai `livesite-letan-web`, nghiệm thu sống `5/5` Cổng thật + `19/19 PASS_TIER1` XNK + đóng đủ PoC `ZALO-R10-01..05`.
