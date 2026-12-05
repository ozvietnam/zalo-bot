# Kế hoạch Spec 021 (`021-va-toan-dien-vong-6`)

Chia `4` luồng song song không chồng tệp trên nhánh cô lập `021-va-toan-dien-vong-6` (kèm kiểm toán độc lập `oz-pr-auditor`):

1. **Nhóm 1 (`ZALO-R5-01`):** `packs/cskh/router.js` (`< 220` dòng) + `packs/cskh/test/router-shtt-021.test.mjs`.
2. **Nhóm 2 (`ZALO-R5-02`):** `core/redact.js`, `core/sanitizer.js`, `scripts/giam-sat/an-danh.js` + `test/core/redact-021.test.mjs`.
3. **Nhóm 3 (`ZALO-R5-03` + `ZALO-R5-05`):** `core/text.js`, `core/quyen-tool-policy.js` (`< 230` dòng), `core/quyen-agent-loop.js` (`< 270` dòng), `core/knowledge/oz-tri-thuc-co-so.json`, `test/core/knowledge-persona.test.mjs` (đồng bộ số thẻ 19) + `test/core/grounding-xnk-021.test.mjs`.
4. **Nhóm 4 (`ZALO-R5-04` + `ZALO-R5-06`):** `core/sdt.js`, `core/customers.js`, `services/webchat-demo/server.js`, `services/omnichannel/server.js`, `packs/hs/vision.js`, `core/webchat-security.js`, `public/webchat/widget.js` (`< 300` dòng), `packs/hs/test/vision-local-url.test.mjs` + `test/core/hotline-media-021.test.mjs`.
5. **Tài liệu & Nghiệm thu:** `docs/ROADMAP.md`, `docs/wiki/{tien-do,log,an-toan}.md`; đủ 4 cổng máy (`kiem-wiki --nghiem`, `npm test`, `npm run eval`, `qa-that --mock`); `oz-pr-auditor` `VERDICT: ĐẠT`; CI + gộp `main` + triển khai `livesite-letan-web` + `nghiem-thu-cong-that.mjs` + kiểm định thực địa HTTPS + gửi báo cáo `measured` cho `oz/oz-kiem-dinh`.

## Constitution Check (Điều I–IX)
- **Điều I–II:** Một cửa gửi `core/gate.js` và khóa phòng `human` không đổi.
- **Điều III–IV:** Siết `verifyGroundedReply` và `extractMoney` (bắt HS nhiều định dạng, ngoại tệ tiền tố, `nghìn`/`tỷ`/`500 đồng`); TDD đỏ trước cho cả `6` nhóm; không nới test cũ.
- **Điều V:** Tri thức XNK sâu đặt đúng chuẩn vào tệp dữ liệu có chủ `core/knowledge/oz-tri-thuc-co-so.json`, không nhúng vào code hay `BASE_SYSTEM`.
- **Điều VI:** `0` dependency mới; giữ `router.js < 220`, `quyen-tool-policy.js < 230`, `quyen-agent-loop.js < 270`, mọi tệp khác `< 300` dòng.
- **Điều VII–IX:** Đóng thêm đường rò `passport`, `stk`/`mst` JSON & `()`, `%3Bsecret=`/`;refresh_token=`, CCCD `.jpg`, loopback sai port & path traversal ở widget; tuyệt đối không lộ secrets/IP nội bộ.
