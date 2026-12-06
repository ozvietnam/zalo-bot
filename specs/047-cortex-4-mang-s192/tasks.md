# Tasks — Spec 047 (`047-cortex-4-mang-s192`)

- [x] `T4701`: Nâng cấp `cleanField`, `sanitizeCortexCard` (`mangTriThuc`), `CORTEX_ASK_RE` và `limit: Math.max(8, cap * 2)` tại `core/oz-cortex-adapter.js` (`148` dòng `< 175`).
- [x] `T4702`: Xuất bản sạch `134/134` thẻ `S-192` 4 mảng (`100 + 10 + 12 + 12`, `0` CJK, `0` `[Hook]`, `0` từ cấm) vào `core/knowledge/oz-cortex-sach.json` (`73` dòng `< 100`).
- [x] `T4703`: Viết TDD `test/core/cortex-4-mang-047.test.mjs`, cập nhật `test/core/cortex-nao-phai-045.test.mjs:23,34`, `docs/tech-radar.json:124-127`, `docs/ROADMAP.md` và `docs/wiki/{an-toan,tien-do,log}.md`.
- [ ] `T4704`: Chạy đủ `kiem-wiki.mjs --nghiem`, `npm test`, `npm run eval`, `qa-that --mock`, mở PR `#356`, qua `oz-pr-auditor` & GitHub CI, gộp `main`, triển khai `livesite-letan-web`, đo sống `8/8` Cortex + `23/23` V20 + `22/22` V19 và gửi
- [x] `T4705`: Vá lỗi dữ liệu do phép đổi tên người dẫn chuyện `Ngân`→`Quyên` ăn vào cụm "ngân hàng" ở bản `S-192` (`PR #356` `a28298c`): sửa `7/7` chỗ "Quyên hàng" → "ngân hàng" trong `core/knowledge/oz-cortex-sach.json:1` (`74` dòng `< 100`), giữ nguyên `2` câu hợp lệ `cf-kn-002`/`cf-kn-007`; thêm mục `3.` hồi quy vào `test/core/cortex-4-mang-047.test.mjs:92`; cập nhật `docs/wiki/{log,tien-do}.md`. PR do Giám đốc zalo-bot tự viết ⇒ giao giám đốc khác gộp (hiến pháp §2–3). báo cáo `measured` về `oz/content-factory`.
