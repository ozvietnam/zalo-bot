# Đặc tả Spec 013: Nâng Não & Kết Nối Hệ Thần Kinh Bé Quyên

- **Nhánh / Trạng thái:** `013-nang-nao-than-kinh-quyen` (Hoàn tất T1301–T1305)
- **Mục tiêu (CEO 04/12/2026):** Biến `ozvietnam/zalo-bot` thành **Chủ quản Bộ Não Quyên** thống nhất (`docs/su-menh-4-repo.md`), nối thông 5 thùy não & 6 trục thần kinh:
  1. **Vòng lặp 28 công cụ động (`Spec 009`, `T1301`):** Tự gọi đa vòng tối đa `8` công cụ miễn phí/lượt (`readOnlyHint: true`), bảo toàn `thoughtSignature` đa lượt Gemini 2.5/3.x, gỡ `AI_CHUA_KIEM`, kiểm chứng đầu ra chống bịa (`FR-010/011`), xin phép khách trước khi gọi công cụ tính điểm (`FR-004`).
  2. **Nhân cách chuẩn & Kho tri thức một chiều `FTS5` (`T1302`):** Chuẩn hoá `QUYEN_PERSONA` (`OZCharacterSchema`), tra nhanh 12 thẻ tri thức chuẩn OZ (HN/TP.HCM, C/O mẫu E, đóng gỗ, khiếu nại, 1688, ủy thác, khóa học, NĐ 37/2026, NĐ 169/2026, SHTT/CBPG).
  3. **Cầu nối `ai-live-v1` & Đầu nối cước `oz-freight-api` (`T1303`):** Endpoint `POST /api/brain/ai-live-v1` dùng chung bộ não Quyên cho sân khấu phát trực tiếp (`quyen.uythacnhapkhau.com`); adapter cước theo chuỗi MCP OZ Rates → `POST /api/mcp/tinh-nhanh` → bảng tĩnh `BIEU_CUOC`.
  4. **Ngữ cảnh thần kinh 3 tầng liên gói (`T1304`):** Kết nối `packs/hs` ↔ `packs/cskh` ↔ `identity-stitch` ↔ `memory-summary` để nhớ mặt hàng, mã HS, xuất xứ, cân nặng, câu hỏi mở, `pendingPaidCall` và giải tham chiếu `"lô này"`, `"thế còn từ Nhật"`.
  5. **Hợp nhất Livesite & Bàn trực (`T1305`):** Thanh trạng thái thần kinh, 2 kịch bản thử nhanh và webhook `ERP_LEAD_WEBHOOK_URL` đẩy `InboundLead` về `erp-xnk`.
