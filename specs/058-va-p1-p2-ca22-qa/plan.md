# Kế hoạch Spec 058: Vá triệt để Ca 22 QA

## Phạm vi tệp sửa (tuân thủ trần dòng Điều VI & VIII)
1. `core/hermes-cskh-playbook.js` (≤ 179 dòng): siết `META_AUTO_ECHO_RE` (neo đúng mẫu auto-reply Page + sửa `150%(?=$|[^\p{L}\p{N}])`) và xuất `isMessengerOrFanpage(channel, chatId)`.
2. `core/quyen-persona.js` (≤ 160 dòng): re-export `isMessengerOrFanpage` và dùng trong `resolvePersonaPreset`.
3. `packs/cskh/index.js` (≤ 260 dòng): dùng `isMessengerOrFanpage(turn?.channel, turn?.chatId || turn?.convId)` trong `handleTier4`.
4. `services/webchat-demo/neural-wiring.js` (**giữ đúng `199` dòng**): import `isMessengerOrFanpage` từ `core/quyen-persona.js` trên dòng sẵn có và truyền đúng `'fb_page'`/`'messenger'`/`'kenhNhom'`/`'kenh11'` vào `receptionBrain.decide`.
5. `services/omnichannel/server.js` (≤ 295 dòng): chặn `isCommentMarker` / `isMetaCommentMarkerOnly` không ghi rác vào `identityStitch.observeTurn`, và lọc `stripMetaCommentMarkers` khi có chữ lẫn marker.
6. `packs/cskh/router.js` (**giữ `218` dòng**), `core/oz-cortex-adapter.js` (≤ 173 dòng), `core/quyen-tool-policy.js` (**giữ `229` dòng**): mở rộng lookahead định lượng không dấu sau `gia\b`, thêm nhóm máy móc đã qua sử dụng / `18/2019` vào `LEFT_GUARD_RE`, giữ lá chắn Não Trái top-1 khi `hasLeftShield && leftScores.length`.
7. Kiểm thử TDD mới: `test/core/ca22-p1-p2-058.test.mjs` (viết đỏ trước khi sửa nguồn).
8. Cập nhật `docs/ROADMAP.md`, `docs/wiki/tien-do.md`, `docs/wiki/an-toan.md`, `docs/wiki/log.md`.

## Cổng kiểm tra bắt buộc
- `node --test test/core/ca22-p1-p2-058.test.mjs` (đỏ trước → xanh sau)
- `npm test`, `npm run eval`, `node scripts/kiem-wiki.mjs --nghiem`, `sg scan` (nếu sẵn có)
- `oz-pr-auditor` chấm ĐẠT trước khi gộp PR
- Kiểm chứng sống sau deploy trên `letan-web.uythacnhapkhau.com` & gửi báo cáo có số đo về `oz/oz-kiem-dinh` và `oz/oz-infra-codex`.

## Constitution Check
| Điều | Quy tắc | Trạng thái |
|---|---|---|
| I | Chỉ `core/gate.js` gửi tin | Đạt (`0` lời gọi gửi mới) |
| II | Sai thì dừng, giữ im phòng người / comment-marker | Đạt (vá `PHÒNG-NGƯỜI-GIẢ` & lọc `observeTurn`) |
| III | Số tiền do code tra, không rò `verifiedNumbers` | Đạt (bảo toàn `allVerifiedNumbers()`) |
| VI | `0` dependency ngoài, trần dòng nghiêm | Đạt (`neural-wiring.js` = `199`, `router.js` = `218`, `quyen-tool-policy.js` = `229`) |
| IX | Không lộ bí mật/IP/STK trên Fanpage | Đạt (thống nhất `isMessengerOrFanpage` chặn STK trên `fb_page`/`messenger`) |
