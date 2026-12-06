# Tasks 052: Vá tái kiểm V21 XNK (`ZALO-R21-01..03`)

- [x] `T5201` Vá `packs/cskh/router.js:53,62` cho `XNK-03` (`ZALO-R21-01`, giữ `218` dòng `<= 220`).
- [x] `T5202` Tạo `core/brain-xnk-guard.js` (`106` dòng `< 130`) và nối vào `core/quyen-agent-loop.js` (`269` dòng) + `core/receptionist-brain.js` (`259` dòng) cho `ZALO-R21-02`.
- [x] `T5203` Vá `core/oz-cortex-adapter.js` (`<= 166` dòng `< 175`) và `offlineFallback` (`core/receptionist-brain.js:109`) cho `ZALO-R21-03` (`túi Gucci giả`), kèm kiểm âm tính `"hàng gia dụng"`.
- [x] `T5204` Thêm TDD `test/core/r21-xnk-shtt-052.test.mjs`, nối `khachOutbox` ở `core/webhook.js:120` & khóa `REFUSAL_RE` `XNK-18` (`core/brain-xnk-guard.js:88`), đồng bộ `docs/ROADMAP.md` & `docs/wiki/{tien-do,an-toan,log}.md`, chạy trọn cổng kiểm máy + đo sống `24/24` trên `letan-web`.
