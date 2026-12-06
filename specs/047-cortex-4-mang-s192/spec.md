# Đặc tả 047 — Tích Hợp 4 Mảng Tri Thức Ra Đơn (`134/134` Thẻ Sạch `S-192`)

## Bối cảnh
Tiếp nhận gói bàn giao **`S-192`** (`content-factory` `PR #12` `06d791c`, tin `ai-memory` `01a249df-8db6-7203-ac25-28ba79d5e2c0`) mở rộng "Não Phải" `Cortex` của Bộ Não Quyên từ `86` lên trọn bộ **`134/134` thẻ sạch (`0` CJK, 4 mảng ra đơn)**, giữ nguyên bất biến:
- **Ưu tiên `Não Trái`:** `23` thẻ chuẩn trong `core/knowledge/oz-tri-thuc-co-so.json` + Cổng OZ luôn đứng trước.
- **Cách ly `moneyCheck` Điều III:** mọi thẻ `Não Phải` có `verifiedNumbers: []`, `allVerifiedNumbers()` chỉ giữ số từ `Não Trái`.
- **Điều VI (`0-dep`, giới hạn dòng):** `core/oz-cortex-adapter.js < 175` dòng (`148`), `core/knowledge/oz-cortex-sach.json < 100` dòng (`73`).

## Phạm vi thay đổi
1. **`core/oz-cortex-adapter.js` (`148` dòng `< 175`):**
   - `cleanField`: lọc sạch dấu `` ` ``, thẻ biên tập `[Hook ...]`, tiền tố slug `Cơ chế CV-W...:` / `1-mo-loi-...:` ở đầu tiêu đề và chuẩn hóa `100% pin` -> `đầy pin` (tránh báo giả `pct:100%` ở `verifyGroundedReply`).
   - `sanitizeCortexCard`: bảo toàn trường phân loại `mangTriThuc`.
   - `CORTEX_ASK_RE` & `rightHub.search(..., { limit: Math.max(8, cap * 2) })`: phủ đầy đủ Mảng 4 (`ky_nang_dan_dat_ra_don`) và tình huống cảng/bãi (`VGM`, `eDO`, tồn đọng `90` ngày, `MEPS`, mã vùng trồng).
2. **`core/knowledge/oz-cortex-sach.json` (`73` dòng `< 100`):** `134/134` thẻ sạch 4 mảng (`100` `nghiep_vu_hai_quan`, `10` `bao_gia_minh_bach`, `12` `cach_lam_cong_ty_oz`, `12` `ky_nang_dan_dat_ra_don`).
3. **TDD & Tài liệu:** `test/core/cortex-4-mang-047.test.mjs`, `test/core/cortex-nao-phai-045.test.mjs`, `docs/tech-radar.json`, `docs/ROADMAP.md`, `docs/wiki/{an-toan,tien-do,log}.md`, `specs/047-cortex-4-mang-s192/*`.
