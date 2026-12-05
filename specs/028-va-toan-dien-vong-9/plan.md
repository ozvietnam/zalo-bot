# Kế hoạch Spec 028 (`028-va-toan-dien-vong-9`)

Chia `4` chú ong thợ song song sở hữu tệp tách rời tuyệt đối trên worktree `028`:
1. **Ong 1 (`ZALO-R8-01` KB/Policy/Brain, `R8-04`, `R8-06` `sec1`):** `core/knowledge/oz-tri-thuc-co-so.json` (`23` thẻ `< 180` dòng, `0` `"tờ khai"`), `core/quyen-tool-policy.js` (`< 250` dòng), `core/text.js` (`< 300` dòng), `core/receptionist-brain.js` (`< 260` dòng), `test/core/grounding-xnk-028.test.mjs`, cập nhật `22 -> 23` trong `test/core/{knowledge-persona,quyen-neural-e2e,grounding-xnk-023,grounding-xnk-027}.test.mjs`.
2. **Ong 2 (`ZALO-R8-02`):** `core/redact.js` (`< 200` dòng), `core/sanitizer.js` (`< 270` dòng), `core/sdt.js` (`< 245` dòng), `core/customers.js` (`< 275` dòng), `test/core/redact-sdt-028.test.mjs`.
3. **Ong 3 (`ZALO-R8-03` & định tuyến `XNK-15/17`):** `packs/cskh/router.js` (`< 230` dòng), `packs/cskh/test/router-shtt-028.test.mjs`.
4. **Ong 4 (`ZALO-R8-01` Agent Loop & `ZALO-R8-05`):** `core/quyen-agent-loop.js` (`< 280` dòng), `packs/hs/render.js`, `test/core/render-forbid-028.test.mjs`.

## Constitution Check (`Điều I–IX`)
- **I. Một cửa gửi:** Giữ nguyên toàn bộ đường gửi qua `core/gate.js`.
- **II–III:** Siết `verifyGroundedReply` (`HS` dấu phẩy, `AED`, ngày trần `dd/mm`, `Ah`/`VDC`) và `extractMoney` (`túi vải bố 600d` vs `giá in 500d`, `TWD/MYR/AED/CHF`).
- **IV. Bằng chứng thắng lời khai:** Mỗi nhóm có TDD test đỏ trước; chạy đủ `4` cổng máy + `5/5` Cổng thật + chấm sống `13/13` ca XNK holdout qua `xnk-truth-verifier.mjs`.
- **V. Tri thức một nhà:** Bổ sung thẻ `hoa-chat-tien-chat-26-28-2026` (`28/2026/NĐ-CP`) và gia cố `vat-giam-8-174-2025`, `shtt-oem-xu-phat`, `che-tai-nd-169-2026`, `oz-van-phong-gio-lam` trong `core/knowledge/oz-tri-thuc-co-so.json`.
- **VI. Đơn giản, 0 phụ thuộc:** `0` dependency mới; giữ trần dòng chặt dưới `300` cho `core/*` (ngoài ngoại lệ `core/engine.js`) và `packs/cskh/*`, `< 180` cho JSON tri thức.
- **VII–IX:** Đóng đứt `findLeak(redact('Bearer ***'))`, `x-api-key`, `?passport=`, `passportNo`, JSON `\nstk:`, `cleanFbStr`, `sec2` kẹp từ XNK, `sec1` ngoài phạm vi và `laChuaDongY` quét sâu `<= 12` tầng.
