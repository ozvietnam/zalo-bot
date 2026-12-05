# Spec 032: Khóa Định Tuyến Bổ Sung Dữ Kiện HS (`choBoSung`) & Failover 3 Mô Hình Khi Gemini `429`

## Ngữ cảnh
Khi chạy Cổng Nghiệm Thu Thực Địa (`scripts/nghiem-thu-cong-that.mjs`) trên `livesite-letan-web:7d14071`, Gemini API gặp `http-429` (`gemini-flash-lite-latest`) + `503` / timeout `15s`:
- Ca 1 vẫn vượt nhờ `packs/hs` tự `autoPick`, nhưng Ca 2 (`"động cơ bước dùng cho máy in 3D"`, khi `hsSession.hasOpenQuestion === true`) bị `isHsFollowUp` (`core/receptionist-brain.js:48`) trả `false` do `SPEC_ANSWER_RE` (`core/receptionist-brain.js:39`) thiếu cụm thông số kỹ thuật (`dong co`, `buoc`, `dung cho`...) và `createReceptionistBrain` mới có `2` mô hình dự phòng (thiếu `'gemini-3.5-flash'`), làm câu trả lời rơi `offlineFallback` sang thẻ pin lithium.

## Yêu cầu
- Mở rộng `SPEC_ANSWER_RE` (`core/receptionist-brain.js:39`) cho các cụm thông số kỹ thuật/ứng dụng động cơ & sản phẩm (`dong co|buoc|huong truc|ly tam|piston|dung cho|lap cho|lam tu|chay bang|xoay chieu|mot chieu|1 chieu|3 pha|1 pha|\d+d`) — không đụng câu ngoài XNK (`tư vấn nhập khẩu`).
- Bổ sung `'gemini-3.5-flash'` vào danh sách `models` mặc định của `createReceptionistBrain` (`core/receptionist-brain.js:129`).
- Nghiệm thu `5/5 ca ĐẠT` Cổng thật, `13/13 PASS_TIER1` & `31/31 PASS` trên `letan-web.uythacnhapkhau.com`, rồi báo cáo `oz/oz-kiem-dinh`.
