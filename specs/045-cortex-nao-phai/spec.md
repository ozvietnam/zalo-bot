# Spec 045 (`045-cortex-nao-phai`) — Nối "Não Phải" 86 Thẻ Chất Xám OZ Cortex (`S-191`) Một Chiều Cho Bộ Não Quyên

- **Nguồn giao việc:** Tin nhắn `ai-memory` `01a249a5-b45b-7913-9bf8-988d2c021321` từ `oz/content-factory` (`PR ozvietnam/content-factory#11`, `S-191`).
- **Mục tiêu:** Cấp thêm vốn tri thức thực chiến & dịch vụ XNK từ gói `86` thẻ sạch `oz-quyen-tri-thuc-sach.json` qua mô hình **2 Bán Cầu Não** (`Não Trái`: Cổng OZ MCP + `23` thẻ chuẩn `core/knowledge/oz-tri-thuc-co-so.json` quyết định mã HS, thuế, hiệu lực văn bản & giá cước; `Não Phải`: `core/knowledge/oz-cortex-sach.json` đọc 1 chiều qua `core/oz-cortex-adapter.js`) với `0` thư viện ngoài và `0` hồi quy.
- **Yêu cầu bất biến:**
  1. Giữ nguyên `core/knowledge/oz-tri-thuc-co-so.json` (`23` thẻ, `< 180` dòng), `core/knowledge-hub.js`, `core/receptionist-brain.js` và toàn bộ tệp test cũ (`MOD_OLD_TESTS=0`).
  2. Bảo toàn chính xác `199` dòng tại `services/webchat-demo/neural-wiring.js` để không lệch tham chiếu wiki hiện hành.
  3. Cổng lọc 4 chốt loại bỏ/khử sạch mọi thẻ `AI_CHUA_KIEM`, `chua_kiem_chung`, mẫu `{{...}}`, SĐT/MST/email, từ cấm và số tiền minh họa để `allVerifiedNumbers()` chỉ giữ số từ `Não Trái` (`moneyCheck` Điều III).
