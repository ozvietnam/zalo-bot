# Đặc tả Spec 037 (`037-va-bien-vong-14`) — Vá biên Vòng 14 (`ZALO-R13-01..05`)

- **Nguồn yêu cầu:** Báo cáo Tái kiểm Độc lập Vòng 13 (`oz-kiem-dinh`, nền `PR #343` / `f04f5c5`).
- **Mục tiêu:** Đóng trọn `5` nhóm phát hiện `ZALO-R13-01..05` ở tầng mã nguồn (`0-LLM`, `render`, `OFFICE_ASK_RE`/`PURE_SPEC_BLOCK_RE`/`forbidTraThue`, `redact`/`EXFIL`/`sdt`, `quyen-tool-policy`/`text`/`router`/`server`), không chạm `ZALO-R9-06` (`chatbot` Coolify) và `ZALO-R12-01` (`GEMINI_API_KEY` quota).
- **Yêu cầu phi chức năng:** Giữ nguyên `0` dependency, một cửa gửi `core/gate.js`, trần dòng từng tệp Hiến pháp Điều VI, không rò bí mật / dữ liệu riêng tư / đường dẫn máy.
