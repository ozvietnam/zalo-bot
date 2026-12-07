# Spec 063 — Hợp Đồng Hai Pha `POST /api/brain/ai-live-v2` (`NDJSON`), Nén Khẩu Ngữ `≤ 45` Chữ & Nhớ Khách Xuyên Phiên (Issue #376 — Chặng 2)

## Bối cảnh & Mục tiêu
Là **Chặng 2 / 3** hiện thực hóa GitHub Issue `#376` đồng bộ cùng [`ozvietnam/ai-live#620`](https://github.com/ozvietnam/ai-live/pull/620) (`41af7e8`):
1. Mở cổng `POST /api/brain/ai-live-v2` trong `core/ai-live-bridge.js` phát luồng **`NDJSON`** (`Content-Type: application/x-ndjson; charset=utf-8`, `X-Accel-Buffering: no`, `Cache-Control: no-store`), giữ tương thích ngược `100%` cho `POST /api/brain/ai-live-v1` (JSON đơn) và có cờ tắt `ZALO_BOT_AI_LIVE_V2=0` (`503 v2-disabled`).
2. **Nhịp 1 (`phase: 'reflex'`, `< 150 ms`, `0-LLM`):** Trả ngay `{ phase: 'reflex', turnId, xungHo, affectState, witLevel, loiMoDau, mauCacheAmThanh }` (`xungHo` chuẩn ASCII `anh | chi | anh_chi` đồng bộ `ai-live#620`).
3. **Nhịp 2 (`phase: 'final'`):** Trả `{ phase: 'final', turnId, ok: true, hopDong: 'ai-live-v2', xungHo, affectState, witLevel, loiNoi, vanBanHienThi, manHinh: { noiDung, canCu }, loai, congCu, bangChungCongCu, factKeyMoi, chuDe, state, chuyenNguoi }`:
   - Khi `kenh === 'live'`: `loiNoi` được nén khẩu ngữ xuống **`<= 45` chữ** (đo trên kết quả sau `chuanHoaCauDoc`, sạch thẻ màu/Markdown, luôn giữ nguyên cụm `"đã hết hiệu lực"` / `"đang tạm ngưng hiệu lực"`), đẩy bảng số liệu & trích dẫn sang `manHinh: { noiDung, canCu }`.
   - Khóa `xungHoKhach`, `recentWitIds`, `liveFacts` bền theo `phienKey` trong `store.sessions`; lọc `nguCanhKhach` (`<= 800` token) + `factKeyDaBiet` trong `<ngu_canh_khach_khong_tin_cay>` không nâng thành `evidence`, chặn `witLevel = 0` khi `chuyenNguoi`/`bacDaChungMinh < 8`/`boChuaKiem`, và giữ `verifyGroundedReply` + `cheSdt`/`redact`/`findLeak` cho cả `loiNoi` và `manHinh`.
   - Khi gọi `agentLoop.run` cho `ai-live-v2`, siết `maxToolsPerTurn: 4` mà vẫn giữ ghim `3` công cụ cốt lõi (`tim_ma_hs`, `tra_thue`, `tra_thu_tuc_nhap_khau`).
