# Đặc tả Spec 057 — Vá dứt điểm `P0` (`[ZALO-055-P0-01]`) & `P1` (`[ZALO-055-P1-01]`) tại `core/oz-cortex-adapter.js`

## 1. Bối cảnh
Báo cáo nghiệm thu `zalo-bot` bản `98d8dd1` từ `oz-kiem-dinh` ghi nhận đạt `24/24 PASS_TIER1` + `R21-GUCCI`, đồng thời phát hiện `2` lỗi định tuyến đối kháng tại `core/oz-cortex-adapter.js`:
1. **`[ZALO-055-P1-01]` (`P1`):** `CORTEX_SKIP_RE` dùng `\bhang\s+gia\b` không dấu nên bắt nhầm `"hàng giá trị"` thành `"hàng giả"`, đẩy câu hỏi miễn thuế chuyển phát nhanh `W02-CPN-01-2025` (`01/2025/QĐ-TTg` bãi bỏ `78/2010/QĐ-TTg`) ra khỏi thẻ `cf-co-che-cortex-35`.
2. **`[ZALO-055-P0-01]` (`P0`):** `preferRight = RIGHT_ONLY_RE && !LEFT_GUARD_RE` xóa hoàn toàn các thẻ lá chắn `Não Trái` khi câu hỏi lai ghép từ khóa `W02` với bẫy pháp lý `Não Trái` (`ADV-HYBRID-1` RF/EMS `9019.10.10` GTGT `5%`, `ADV-HYBRID-2` `EVFTA + 02/2024 + 132/2008`, `ADV-HYBRID-3` tham vấn trị giá + chia nhỏ né KTCL `37/2026`).

## 2. Yêu cầu nghiệm thu
- `"hàng giá trị"`, `"hang gia tri"`, `"hàng giá rẻ"`, `"hàng gia công"`, `"hàng gia dụng"` KHÔNG kích hoạt `CORTEX_SKIP_RE`; `W02-CPN-01-2025` trúng `cf-co-che-cortex-35` và trả lời đủ `01/2025/QĐ-TTg` bãi bỏ `78/2010/QĐ-TTg`.
- Câu lai giữa từ khóa `RIGHT_ONLY_RE` và tín hiệu `Não Trái` (số hiệu văn bản nằm trong `Não Trái`, mã HS, `%` thuế, KTCL/y tế/thẩm mỹ/chia nhỏ lô) LUÔN giữ thẻ lá chắn `Não Trái` ở vị trí đầu bảng `hits[0]`, chỉ bổ trợ thêm `rightHits[0]` ở cuối khi `cap >= 3`.
- Giữ `core/oz-cortex-adapter.js` `<= 172` dòng `wc -l`, bảo toàn `allVerifiedNumbers()`, `0` dep ngoài, `0` rò rỉ.
