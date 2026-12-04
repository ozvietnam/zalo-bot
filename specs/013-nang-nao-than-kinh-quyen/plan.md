# Kế hoạch Kiến trúc Spec 013: Não & Hệ Thần Kinh Bé Quyên

## Sơ đồ tệp mới & sửa đổi (Mọi tệp `< 300` dòng — Điều VI, `0` dependency mới)

```text
core/
├── quyen-tool-policy.js      (198 dòng) — Phân loại 28 tool (mien_phi/cam/tinh_diem), lọc AI_CHUA_KIEM, chống bịa
├── quyen-agent-loop.js       (244 dòng) — Vòng lặp Gemini đa lượt giữ thoughtSignature + cổng xác nhận FR-004
├── quyen-persona.js          (105 dòng) — Hồ sơ QUYEN_PERSONA khớp OZCharacterSchema & nhân xưng kênh
├── knowledge-hub.js          (182 dòng) — Kho tri thức một chiều SQLite FTS5 + normVi
├── ai-live-bridge.js         (166 dòng) — Cổng HTTP POST /api/brain/ai-live-v1 (timingSafeEqual + TTS sanitizer)
├── freight-neural-adapter.js (129 dòng) — Adapter cước rút-cắm: MCP -> oz-freight-api HTTP -> bảng cước tĩnh
├── neural-context.js         (192 dòng) — Đồng bộ ký ức 3 tầng & giải tham chiếu liên gói
├── receptionist-brain.js     (199 dòng) — Não điều phối trung tâm (hs_agent / hs_lookup / cskh_rule / chat_le_tan / handoff)
└── knowledge/
    └── oz-tri-thuc-co-so.json (102 dòng) — 12 thẻ tri thức chuẩn OZ Việt Nam

packs/cskh/
├── index.js                  (210 dòng) — Gói CSKH + móc nối hs_agent, onJobResult & cauDangTra
└── neural-hook.js            (106 dòng) — Điều phối lượt agent, việc nền onJobResult & chọn mặt hàng nối mạch

services/webchat-demo/
├── neural-wiring.js          (175 dòng) — Nối đủ 5 thùy não + ERP dual webhook + /demo-api/neural-status
└── server.js                 (244 dòng) — Livesite WebChat + /api/brain/ai-live-v1 + Bàn Lễ Tân

public/webchat/demo.html      (182 dòng) — Thanh trạng thái thần kinh #neural-bar & nút thử đa công cụ/nối mạch
```

## Bất biến bảo vệ
- Giữ nguyên `server.js` (124 dòng), `core/gate.js`, `core/gate-decide.js`, `packs/hs/*` (0 thay đổi hành vi Zalo Bot cũ).
- Công cụ tính điểm chỉ chạy sau khi khách gõ xác nhận (`CONFIRM_PAID_RE`), kèm bật `choKhachTraLoi: true` trong phiên.
