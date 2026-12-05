# Spec 026: Ổn định vòng tự sửa văn bản (`doc:`) và khử cắt câu dự phòng (`XNK-04`)

## Ngữ cảnh
Khi đo sống `probe-live-023` trên `livesite-letan-web` (`ee89649`, Spec 025):
- `26/27` tiêu chí sống đạt (`typo_may_rua_mat` `3/3`, `XNK-10`, `XNK-13`, `XNK-14`, `XNK-22`, `XNK-23`, `ZALO-R6-02` SHTT/ngoại tệ/cước, `vat8-cntt`, `hotline`, toàn bộ kiểm tra bảo mật).
- Riêng `ZALO-R6-06-XNK-04` chuyển đúng sang `hs_agent` và không lặp `9019`, nhưng Gemini tự nhớ ra `14/2018/TT-BYT` nên bị `verifyGroundedReply` chặn (`verify:doc:14/2018/TT-BYT`) cả ở lượt tự sửa vì:
  1. `repairHint` trong `core/quyen-agent-loop.js` chỉ báo chung cho mọi lỗi ngoài `hs:`, chưa nêu rõ `BỎ HẲN văn bản <số hiệu>` cho nhánh `doc:`.
  2. Dự phòng `buildSafeFallbackFromTraces` (`core/quyen-tool-policy.js:194`) cắt `clipClean(..., 320)` đúng trước cụm `VAT 8% (NĐ 174/2025/NĐ-CP) hoặc 10%.` và có nguy cơ lộ chú thích nội bộ `(KHÔNG gọi tra_thue...)` nếu nới độ dài.

## Yêu cầu chức năng
1. Khi `verifyGroundedReply` chặn vì `doc:<số hiệu>`, `repairHint` nêu rõ `BỎ HẲN văn bản <số hiệu>` (sau khi `sanitizeUntrusted`) và chỉ giữ số hiệu văn bản có nguyên văn trong Ghi chú tri thức hoặc gọi `hoi_phap_luat` / `tra_hieu_luc_van_ban`; vẫn giữ nguyên quy tắc không đẩy bản nháp `model` chưa kiểm vào `contents` và giữ `core/quyen-agent-loop.js` `< 270` dòng.
2. Trong `buildSafeFallbackFromTraces`, loại bỏ chỉ dẫn nội bộ `(KHÔNG gọi tra_thue...)` trước khi hiển thị ghi chú KB và nới `clipClean` ghi chú KB lên `420` ký tự để giữ trọn căn cứ pháp lý (không bị cắt lửng `VAT 8%…`).
3. Toàn bộ kiểm thử (`npm test`, `npm run eval`, `qa-that --mock`, `kiem-wiki.mjs --nghiem`), `5/5` Cổng thật và `probe-live-023` phải xanh tuyệt đối.
