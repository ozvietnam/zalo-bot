# Spec 070: Khớp 1-1 luồng NDJSON 4 pha `streamDeltas: true` với `ai-live` (`PR #625` & `PR #626`)

## Bối cảnh
- Kho đối tác `ozvietnam/ai-live` đã gộp `PR #625` (`b3120f5`) và `PR #626` (`a9be5bc`): `goiAiLiveV2` gửi `streamDeltas: true` trong JSON body `POST /api/brain/ai-live-v2` khi caller đăng ký `onDelta`/`onProgress`, và đọc 4 pha `reflex | progress | delta | final` kèm `displayOnly` + `turnId` thuần chữ (`/^luot-[a-z]+$/`).

## Yêu cầu chức năng
1. `core/ai-live-bridge.js`:
   - Khi không truyền `b.turnId`, sinh mặc định `luot-<10 chữ thường a-z>` từ `randomBytes(10)` (không chứa dãy `>= 8` chữ số).
   - Truyền `streamDeltas: b.streamDeltas === true` và `turnId` vào `onAsk`.
   - Trong `emitDelta`, tôn trọng `displayOnly: Boolean(displayOnly)`: nếu `displayOnly === true` thì giữ `speechText: ''`; nếu `displayOnly === false`, làm sạch & chuẩn hóa đọc TTS (`chuanHoaCauDoc`) không còn thẻ `{b}`/`**`.
2. `core/ai-live-v2-helper.js`:
   - Nhận `streamDeltas = false`, `turnId = ''` trong `onAsk`. Khi `Boolean(streamDeltas ?? opts?.streamDeltas) && hopDong === 'ai-live-v2'`, phát `emitProgress` trước khi gọi công cụ và phát từng câu qua `createSafeSentenceStreamer` ra `emitDelta` (kèm `chuanHoaCauDoc(speechText)` khi `!displayOnly` và `''` khi `displayOnly`).
   - Khi không gửi `streamDeltas` (hoặc `false`), giữ nguyên mặc định 2 pha (`reflex` + `final`) tương thích ngược 100%.
