# Kế hoạch Triển khai Spec 047 (`047-cortex-4-mang-s192`)

- Rút đơn độc thư `01a249df` (`content-factory · S-192`), mở nhánh `047-cortex-4-mang-s192` từ `main @ 942762b`.
- Nâng `core/oz-cortex-adapter.js` (`148` dòng `< 175`) + xuất `core/knowledge/oz-cortex-sach.json` (`73` dòng `< 100`, `134/134` thẻ sạch).
- Viết TDD `test/core/cortex-4-mang-047.test.mjs` + đồng bộ `test/core/cortex-nao-phai-045.test.mjs`, `docs/tech-radar.json`, `docs/ROADMAP.md`, `docs/wiki/{an-toan,tien-do,log}.md`.
- Qua 4 cổng máy cục bộ (`kiem-wiki --nghiem`, `npm test`, `npm run eval`, `qa-that --mock`), mở PR `#356`, qua `oz-pr-auditor` + CI, gộp `main`, triển khai `livesite-letan-web`, đo sống `23/23` V20 + `8/8` Cortex (`5` cũ + `3` mới Mảng 4/W03) + `22/22` V19, và gửi báo cáo `measured` cho `oz/content-factory`.
