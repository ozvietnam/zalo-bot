# Kế hoạch Spec 024 (`024-sua-bo-sung-du-kien-va-xnk`)

- Không thêm dependency, chỉ sửa các tệp sẵn có + 1 tệp kiểm thử mới `test/core/bo-sung-rearm-xnk-024.test.mjs`:
  1. `core/store/queue.js`: bổ sung `byMaLuot` + `rearmStmt` trong `jobsTable(db)` khi `add(j)` gặp `UNIQUE` và `j.rearm === true` và dòng cũ đã `done`/`expired`/`failed`, tăng `gen` trong `context` JSON.
  2. `core/jobs.js`: truyền `rearm: Boolean(job.rearm || job.context?.boSung)` trong `add()`, và gắn hậu tố `:r<gen>` khi `c.gen > 0` vào `turnId`, `pj:...`, `j:...`, `nv`, `guiThoai`.
  3. `core/knowledge/oz-tri-thuc-co-so.json`: cập nhật nội dung & từ khóa 3 thẻ `attp-nd-46-2026-tam-ngung`, `lcl-phu-phi-tri-gia-hq`, `thiet-bi-tham-my-rf-ems-byt` (giữ nguyên 21 thẻ, `< 180` dòng).
  4. `packs/cskh/router.js`: thêm `(?<![\d.,])` trước `\d+` ở `hasAirSign` (giữ `< 220` dòng).
  5. Cập nhật `docs/ROADMAP.md`, `docs/wiki/tien-do.md`, `docs/wiki/log.md` (+ kiểm soát số dòng ở `docs/wiki/an-toan.md` nếu có nhắc).
