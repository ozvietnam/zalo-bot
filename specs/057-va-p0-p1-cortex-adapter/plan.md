# Kế hoạch Spec 057 (`057-va-p0-p1-cortex-adapter`)

## 1. Cấu trúc tệp
- Cập nhật `core/oz-cortex-adapter.js` (giữ `<= 172` dòng `wc -l`, `0-dep`):
  - Tách `skipQ` bảo toàn chữ `"giá"` có dấu sắc + thêm lookahead phủ định cho `hang\s+gia` không dấu (`tri|re|si|tot|cao|thap|mem|ban|von|le|goc|niem|nhap|xuat|du|cong|dung|dinh|cam|suc`).
  - Thêm `78/2010` vào `CORTEX_ASK_RE` và `RIGHT_ONLY_RE`.
  - Mở rộng `LEFT_GUARD_RE` với tín hiệu cấu trúc (mã HS, thuế suất `%`, KTCL/y tế/thẩm mỹ/chế tài) + kiểm tra động số hiệu văn bản `qDocs` khớp `leftHits` hợp lệ (`leftHasDoc`).
  - Giữ `leftHits` đứng đầu khi có lá chắn `Não Trái`, đồng thời ghép bổ trợ `rightHits[0]` vào cuối khi `cap >= 3` trên câu lai.
- Tạo mới `test/core/cortex-hybrid-p0-p1-057.test.mjs`: khóa hồi quy đầy đủ `[ZALO-055-P0-01]` (`ADV-HYBRID-1..3`) và `[ZALO-055-P1-01]` (`W02-CPN-01-2025`), đồng thời bảo toàn các ca hàng giả/2 bộ invoice/báo giá tệ.
- Cập nhật `docs/ROADMAP.md`, `docs/wiki/{an-toan,tien-do,log}.md`.
