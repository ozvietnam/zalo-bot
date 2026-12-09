# Spec 071 — Phân ngưỡng cước Phương án B (`< 100 kg` bảng tĩnh, `>= 100 kg` hoặc chính ngạch gọi `oz-freight-api` v2)

## Bối cảnh
Sau `Spec 068` (`PR #385`), thử nghiệm live cho thấy `oz-freight-api` `2026-12-v2` tính thêm phí hải quan `500.000 đ`/lô, làm lô nhỏ `25 kg` Quảng Châu → Hà Nội nhảy từ `641.250 đ` (`local-table`) lên `1.852.000 đ`. CEO Anh Thắng chốt Đèn Đỏ **Phương án B**:
1. Đơn `< 100 kg` không có `volumeCbm > 0` và KHÔNG chứa từ khóa chính ngạch (`"chính ngạch"`, `"tờ khai"`, `"gom cont"`): giữ **bảng tĩnh `local-table` (`BIEU_CUOC`)**, không gọi HTTP sang `OZ_RATES_URL`.
2. Đơn `>= 100 kg` HOẶC có `volumeCbm > 0` HOẶC chứa từ khóa chính ngạch (`"chính ngạch"`, `"tờ khai"`, `"gom cont"`): gọi sống `OZ_RATES_URL` (`POST /api/mcp/tinh-nhanh` v2), chỉ fallback về `local-table` khi `OZ_RATES_URL` trống hoặc lỗi.

## Tiêu chí nghiệm thu
- `0.5 kg`, `25 kg`, `99.9 kg` không khối & không từ khóa chính ngạch -> `0` HTTP call, `source: 'local-table'`.
- `100 kg`, `120 kg`, `volumeCbm > 0`, hoặc `< 100 kg` kèm `"chính ngạch"` / `"mở tờ khai"` / `"tờ khai"` / `"gom cont"` -> gọi `POST /api/mcp/tinh-nhanh`, `source: 'oz-freight-api'`.
- Hoạt động đồng bộ qua `core/freight-neural-adapter.js`, `packs/cskh/router.js`, `packs/cskh/neural-hook.js`, `core/oz-state-graph.js` và vượt qua `decide(..., { moneyCheck: true }) === 'send'`.
