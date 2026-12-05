# Kế hoạch Spec 024 (`024-sua-bo-sung-du-kien-va-xnk`)

- Không thêm dependency, chỉ sửa các tệp sẵn có + 1 tệp kiểm thử mới `test/core/bo-sung-rearm-xnk-024.test.mjs`:
  1. `core/store/queue.js`: bổ sung `byMaLuot` + `rearmStmt` trong `jobsTable(db)` khi `add(j)` gặp `UNIQUE` và `j.rearm === true` và dòng cũ đã `done`/`expired`/`failed`, tăng `gen` trong `context` JSON.
  2. `core/jobs.js`: truyền `rearm: Boolean(job.rearm || job.context?.boSung)` trong `add()`, và gắn hậu tố `:r<gen>` khi `c.gen > 0` vào `turnId`, `pj:...`, `j:...`, `nv`, `guiThoai`.
  3. `core/knowledge/oz-tri-thuc-co-so.json`: cập nhật nội dung & từ khóa 3 thẻ `attp-nd-46-2026-tam-ngung`, `lcl-phu-phi-tri-gia-hq`, `thiet-bi-tham-my-rf-ems-byt` (giữ nguyên 21 thẻ, `< 180` dòng).
  4. `packs/cskh/router.js`: thêm `(?<![\d.,])` trước `\d+` ở `hasAirSign` (giữ `< 220` dòng).
  5. Cập nhật `docs/ROADMAP.md`, `docs/wiki/tien-do.md`, `docs/wiki/log.md` (+ kiểm soát số dòng ở `docs/wiki/an-toan.md`).

## Constitution Check (`Điều I–IX`)
- **I. Một cửa gửi:** Giữ nguyên mọi tin đi qua `core/gate.js` / `handoff.note`; không thêm lời gọi gửi trực tiếp.
- **II. Người trước máy:** `nhuongNguoi` giữ kiểm tra phòng `'human'` trước khi poll và gắn `${genTag}` cho khóa `:nv` để thông báo bàn giao không bị nuốt trùng qua nhiều lượt bổ sung.
- **III. Số tiền do code tra:** Không nới `moneyCheck` hay `verifyGroundedReply`.
- **IV. Bằng chứng thắng lời khai:** Mọi nhánh re-arm (`gen = 1, 2`, `expired`, `failed`, `baoTienDo`, `nhuongNguoi`, `guiThoai`, `recover`), fallback `XNK-04/14/22` và ReDoS đều có test offline trong `test/core/bo-sung-rearm-xnk-024.test.mjs`; trạng thái tài liệu tách rõ việc đã kiểm tại nhánh vs việc nghiệm thu sau gộp `main`.
- **V. Tri thức một nhà:** Dữ liệu ở `core/knowledge/oz-tri-thuc-co-so.json` (`< 180` dòng, `21` thẻ).
- **VI. Đơn giản, 0 phụ thuộc:** Không thêm dependency; giữ mọi tệp `< 300` dòng (`router.js < 220`).
- **VII. Sai thì dừng & Idempotent:** Không ghi đè job đang `waiting`/`polling`; mọi khóa `outbox` & `audit.turn_id` của cùng `maLuot` ở các thế hệ re-arm đều có hậu tố `:r<gen>` đồng nhất qua cả `recover()`.
- **VIII. Trung thực với khách:** Giữ cảnh báo gợi ý HS, từ chối 2 bộ invoice (`XNK-22`), từ chối áp nhóm y tế thiếu hồ sơ (`XNK-04`).
- **IX. Bí mật & dữ liệu riêng tư:** Không chứa từ cấm hiến pháp, mã `9018`/`9019`, PII hay IP nội bộ.
