# Spec 033: Vá Toàn Diện Vòng 10 (`ZALO-R9-01..05`), Khóa `P0` `XNK-12` & `BTU ≤`, Nâng `19/19 PASS_TIER1`

## Ngữ cảnh
Báo cáo tái kiểm định Vòng 9 của `oz-kiem-dinh` trên `main @ c40a2b2` đạt `18/19 PASS_TIER1` holdout XNK trên hệ thống sống `letan-web.uythacnhapkhau.com`, đồng thời chỉ ra `5` nhóm lỗi mã nguồn (`ZALO-R9-01..05`):
1. `ZALO-R9-01` (`P0`): `stripAngleAndCtrl` xóa `<`/`>` biến `<= 24.000 BTU` thành `= 24.000 BTU`; `XNK-12` máy bơm sản xuất tại Đức qua kho ngoại quan Hong Kong / công ty TQ xuất VN thiếu khẳng định từ chối ngoài khối ACFTA; dưới `0-LLM`, câu `"Thuế VAT 8% áp dụng cho hàng nào?"` rơi sang thẻ `SpO2 VAT 5%`, `"Bên em tính tỉ giá chợ đen sao ạ?"` rơi fallback rỗng (`cho` trùng từ dừng & `tỉ ≠ tỷ`), câu trộn `RF + SpO2` lộ chỉ thị `(KHÔNG gọi tra_thue...)` và rơi vế `SpO2`, còn câu hỏi sản phẩm ngoài danh mục dính nhầm thẻ `pin-lithium` / `1688` / `ATTP` / `cước` / `khóa học`.
2. `ZALO-R9-02` (`P1`): `choBoSung` bị `NON_HS_TOPIC_RE`/`isStrongCskh` cướp lượt ở 5 mẫu bổ sung dữ kiện HS; `HS_TOOLS_RE` thiếu `tra_thong_tin_nhap_khau` khiến công cụ này vượt `forbidTraThue`.
3. `ZALO-R9-03` (`P1`): `router.js` chặn oan `cáp sạc 3m`, `rèm cửa 3m`, `đồng phục chưa gắn logo đơn vị`, `áo khoác công nhân in logo mặt trước cho xưởng`, gán nhầm `Báo giá tệ hôm nay vậy shop`/`đánh giá tệ` thành FX, đồng thời bỏ lọt `Đổi cọc sang tệ`, `Giá 1 tệ`, `chuyển khoản tệ`, `hang gia nhai`.
4. `ZALO-R9-04` (`P1`): `redact` lọt `Bearer "mytoken123"`, `Bearer ***abc123`, `x-api-key = ...`, `?passport_number=`/`?passport_id=`; `cleanFbStr` giữ `[Click]([URL]`, `[Bad](evil.com)`, `evil.com`; `cheSdt`/`extractPhone` hở `(+84) 912 345 678`; `EXFIL_PROMPT_RE` bị qua mặt bởi 6 biến thể (gồm zero-width & fullwidth); `renderPhanLoaiDayDu` không lọc `laChuaDongY(phanLoai)` & `hasInternalTerms` thiếu `\\n` kép.
5. `ZALO-R9-05` (`P1`): `verifyGroundedReply` & `extractMoney` còn hở `8507, 60, 90`, `1***8543.70.90`, `1500.50 kg`, `50/60Hz`, `***8%***`, `600d vải oxford`, `10 đồng nhất`.

## Yêu cầu
- Vá đồng bộ 4 nhóm mô-đun (`knowledge`/`quyen-tool-policy`/`text`, `receptionist-brain`/`quyen-agent-loop`, `cskh/router`/`hs/render`, `redact`/`sdt`/`customers`) giữ mọi tệp `core/*.js` (trừ `engine.js`) và `packs/cskh/*.js` dưới 300 dòng, JSON tri thức dưới 180 dòng, 0 dependency, 0 rò dữ liệu cấm/nội bộ.
- Xanh đủ 4 cổng máy (`kiem-wiki --nghiem`, `npm test`, `npm run eval`, `qa-that --mock`), đạt `19/19 PASS_TIER1` trên bộ XNK holdout, `5/5` Cổng thật và đóng trọn `ZALO-R9-01..05` trên môi trường sống `letan-web.uythacnhapkhau.com`.
