# Danh sách việc Spec 024 (`024-sua-bo-sung-du-kien-va-xnk`)

- [x] `T2401` Tái vũ trang dòng `jobs` đã kết thúc khi `bo_sung_du_kien` trả lại cùng `maLuot` (`core/store/queue.js`, `core/jobs.js`), bảo toàn chống trùng & khôi phục sau sự cố.
- [x] `T2402` Gia cố 3 thẻ tri thức `XNK-04` (không lặp mã 90xx), `XNK-14` (`09/2026/NQ-CP` + `15/2026/NQ-CP` + `15/2018/NĐ-CP`), `XNK-22` (`từ chối` 2 bộ invoice, `39/2015/TT-BTC`, `60/2019/TT-BTC` ở đầu câu 1 & từ khóa #1) và thêm `(?<![\d.,])` ở `hasAirSign` (`packs/cskh/router.js`).
- [x] `T2403` Viết test TDD (`test/core/bo-sung-rearm-xnk-024.test.mjs`), cập nhật `wiki` + `ROADMAP.md`, chạy 4 cổng máy xanh (`EXIT=0`).
- [x] `T2404` Kiểm toán `oz-pr-auditor` (`ĐẠT`), gộp PR #330 vào `main` (`37ceb52`), triển khai `livesite-letan-web:37ceb52` và đo **`5/5` `nghiem-thu-cong-that.mjs`** (`Ca 2` chốt `8501.10.22`).
