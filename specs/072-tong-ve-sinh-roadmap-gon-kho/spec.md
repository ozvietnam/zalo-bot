# Spec 072 — Tổng Vệ Sinh #4: Rút gọn `docs/ROADMAP.md` & dọn rác kho

## Mục tiêu
- Rút `docs/ROADMAP.md` từ `45.6 KB` (`105` dòng) xuống `<= 80` dòng và `<= 8 KB`, chuyển toàn bộ lịch sử `Spec 001–071` sang `docs/lich-su/roadmap-2026.md`.
- Đưa tổng ghi chép nóng dưới trần `10.000` token (`roadmap_BLOAT` & `HOT_CONTEXT_BLOAT` về `0`).
- Vá gốc lỗi tạo thư mục rác `:memory:` tại `services/webchat-demo/server.js:76`, dọn `deadCandidateCount` về `0`, giữ `16/16` wiki & toàn bộ bộ test xanh.
