# Tasks Spec 056 — Kế thừa `bot-zalo`, `Bùi Tâm`, Fanpage `fange`, `Hermes`

- [x] T5601 Khởi tạo worktree cô lập `056-ke-thua-bui-tam-fange-hermes` & hồ sơ Spec 056
- [x] T5602 Tạo `core/hermes-cskh-playbook.js` (`BUI_TAM_PERSONA`, lọc `PHÒNG-NGƯỜI-GIẢ`, `isMetaCommentMarkerOnly`, `isIconOrStickerOnly`, chân dung & phản đối Hermes)
- [x] T5603 Nối vào `core/quyen-persona.js`, `core/human-detector.js`, `channels/messenger.js`, `packs/cskh/index.js`, `core/triage-router.js`, `core/receptionist-brain.js`, `services/webchat-demo/neural-wiring.js`, `services/omnichannel/server.js`
- [x] T5604 Bổ sung 8 thẻ sạch `cf-hm-201-01..08` vào `core/knowledge/oz-cortex-sach.json` (`190` thẻ) & `core/oz-cortex-adapter.js`
- [x] T5605 Cập nhật bộ test Cortex, viết `test/core/hermes-bui-tam-fange-056.test.mjs`, cập nhật `docs/ROADMAP.md` & `docs/wiki/*`
- [ ] T5606 Chạy xanh `kiem-wiki.mjs --nghiem`, `npm test`, `npm run eval`, kiểm toán `oz-pr-auditor`, CI xanh, gộp `main` & probe sống `letan-web`
