# Spec 060: Khôi phục cá tính Bé Quyên, Khóa xưng hô bền theo khách & Dự phòng LLM2 chống sập 503

## Tóm tắt vấn đề thực tế (`chat=...ae25d22478`, 2026-12-07)
1. **Rơi `0-LLM` khi Gemini `503` / `timeout`:** `services/webchat-demo/server.js` và `core/receptionist-brain.js` / `core/quyen-agent-loop.js` chỉ gọi Gemini (`timeoutMs = 8000`) và chưa nối `LLM2` (`createLlm2`, `MiniMax-M3.1-Flash`), khiến khi Gemini nghẽn `503`, toàn bộ hội thoại rơi vào mẫu văn bản tĩnh `offlineFallback` và `packs/cskh`.
2. **Loạn xưng hô qua nhiều lượt:** Nút mở đầu `public/webchat/landing.html:37` gài sẵn `"Xin chào, em muốn..."`; sang lượt 2 khách tự xưng `"anh"` nhưng hệ thống không khóa `xungHoKhach`, dẫn tới câu chờ, mẫu CSKH và `render.js` xen kẽ `"anh/chị"`, `"bạn"`, `"anh"`, `"chị"`.
3. **Mất màu cá tính Bé Quyên & lỗi trích chuỗi:** `core/quyen-persona.js` chưa có bộ quy tắc phong cách của Bé Quyên từ canon `ai-live` (`Quyên xinh XNK`), `STRONG_CSKH_SET` chặn luôn lượt xã giao/hướng dẫn khi LLM đang sống, `LENH_DAU_RE` bỏ sót `"tra cưu giúp anh"`, và `parseFreightParams` làm rụng dấu tiếng Việt kèm dính tên địa danh `"gia dung quang chau"`.

## Yêu cầu chức năng
1. Tách mô-đun thuần `core/quyen-soul.js` (< 160 dòng, 0 dep ngoài, 0 từ cấm):
   - `QUYEN_STYLE_RULES`: giọng Hà Nội tự nhiên, đồng điệu cảm xúc/mặt hàng trước khi nói nghiệp vụ, giữ nét nghề chứng từ OZ, cấm rập khuôn `"Dạ về..."`.
   - `detectCustomerHonorific`, `resolveConversationHonorific`, `applyHonorific`: khóa bền `'anh'` / `'chị'` theo hội thoại, thay sạch `"anh/chị"`, `"bạn"` trong `"Cần bạn cho biết thêm"` và sửa cả lỗi LLM gọi nhầm chiều ngược mà không đụng `"tiếng Anh"`, `"nước Anh"`, `"gửi ảnh"`.
   - `cskhFactNote`, `humanizeOfflineKbReply`, `callLlm2Agent`: cấp số liệu OZ kiểm chứng cho LLM trả lời tự nhiên ở lượt chào/hướng dẫn/tư vấn, làm mềm fallback, và chuyển đổi vòng gọi công cụ `agentLoop` sang `LLM2`.
2. Khóa `xungHoKhach` xuyên suốt `core/receptionist-brain.js`, `core/quyen-agent-loop.js`, `services/webchat-demo/neural-wiring.js`, `core/webchat-gateway.js`, `packs/cskh/index.js`, `packs/cskh/neural-hook.js`, `packs/hs/dang-tra.js`.
3. Nối `LLM2` (`duPhong` + `uuTien`) vào `receptionist-brain`, `quyen-agent-loop`, `services/webchat-demo/server.js`, `services/omnichannel/server.js`, kèm `packs/hs/llm2.js` hỗ trợ `toolChoice`.
4. Vá `LENH_DAU_RE` (`packs/hs/ky-luat-hoi.js:145`), `parseFreightParams` (`packs/cskh/router.js:132`), và lời mở đầu `public/webchat/landing.html:37`.
