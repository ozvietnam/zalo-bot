# Kế hoạch Spec 027 (`027-va-toan-dien-vong-8`)

Chia `4` chú ong thợ song song sở hữu tệp tách rời tuyệt đối trên worktree `027`:
1. **Ong 1 (`ZALO-R7-01`, `R7-04`, `R7-06`):** `core/quyen-tool-policy.js` (`< 230` dòng), `core/text.js` (`< 300` dòng), `core/knowledge/oz-tri-thuc-co-so.json` (`22` thẻ `< 180` dòng), `core/receptionist-brain.js` (`< 300` dòng), `test/core/grounding-xnk-027.test.mjs`.
2. **Ong 2 (`ZALO-R7-02`):** `packs/cskh/router.js` (`< 220` dòng), `packs/cskh/test/router-shtt-027.test.mjs`.
3. **Ong 3 (`ZALO-R7-03`):** `core/redact.js`, `core/sanitizer.js`, `core/sdt.js`, `core/customers.js` (tất cả `< 300` dòng), `test/core/redact-sdt-027.test.mjs`.
4. **Ong 4 (`ZALO-R7-05`):** `packs/hs/render.js`, `core/jobs.js` (`< 300` dòng), `core/store/queue.js` (`< 300` dòng), `core/quyen-agent-loop.js` (`< 270` dòng), `test/core/render-jobs-forbid-027.test.mjs`.

## Constitution Check (`Điều I–IX`)
- **I. Một cửa gửi:** Giữ nguyên mọi đường gửi qua `core/gate.js` + bổ sung `askKey` khi `jobs.js` gửi `job_result`.
- **II–III:** Không nới `verifyGroundedReply` hay `moneyCheck`; đóng thêm biến thể né HS/tiền/`evNums`.
- **IV. Bằng chứng thắng lời khai:** Mỗi nhóm đều có TDD test đỏ trước; chạy trọn `4` cổng máy + `5/5` Cổng thật + đo sống HTTPS (`XNK-05`, `XNK-04`, `sec2`, `R7-02`).
- **V. Tri thức một nhà:** Bổ sung thẻ `tbyt-loai-b-chuong-90-vat5` trong `oz-tri-thuc-co-so.json`; đọc tiền tố cấm động trong `forbidTraThue`.
- **VI. Đơn giản, 0 phụ thuộc:** `0` dependency mới; giữ trần dòng (`quyen-tool-policy.js < 230`, `quyen-agent-loop.js < 270`, `oz-tri-thuc-co-so.json < 180`, `router.js < 220`, các tệp `core/*` `< 300`).
- **VII–IX:** Chặn race mất việc nền (`updateIfGen`), khóa sạch `CHUA_DONG_Y` đa tầng, bí mật/PII, Markdown `javascript:`, và chỉ dẫn nội bộ.
