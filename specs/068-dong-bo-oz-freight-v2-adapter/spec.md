# Spec 068: Đồng bộ đầu nối cước `core/freight-neural-adapter.js` theo hợp đồng `oz-freight-api` `2026-12-v2`

- **Kích hoạt từ:** Thư `oz/oz-freight-api` (`01a2588a-305f-78b0-8b6b-c237f6c5cb78`) thông báo đã bật `MCP_TOKEN` cho `https://rate.uythacnhapkhau.com/api/mcp/*`.
- **Thực đo đối chiếu live `POST /api/mcp/tinh-nhanh`:**
  - Hợp đồng `2026-12-v2` yêu cầu `{ from, to, mode ('sea'|'land'|'rail'|'air'|'consol'|'all'), weight_kg, volume_cbm }` (`mode: 'road'` trước đây bị HTTP `400`).
  - Hợp đồng v2 trả về `{ ok: true, options: [{ kind, carrier, total_days, total_price_vnd, don_gia_kg_vnd, don_gia_cbm_vnd }], de_xuat_nhanh: { re_nhat: ... } }`, nên `normalizeRemote` cũ trả `null` và luôn rơi về `local-table`.

## Yêu cầu bắt buộc
1. Giữ nguyên tương thích ngược 100% với luồng MCP v1 & mock test `v1` (`test/core/neural-bridges.test.mjs`, `test/core/quyen-neural-e2e.test.mjs`).
2. Chuẩn hóa payload gửi `oz-freight-api`: ánh xạ `mode` (`'road'` -> `'land'`), gán `from`/`to` từ `origin`/`dest`/`route`, đảm bảo `weight_kg` và `volume_cbm` dương khi có ít nhất một đại lượng cân/khối; nếu cả hai đều `null` thì bỏ qua HTTP và trả về `local-table` (`kind: 'general'`).
3. Nâng cấp `normalizeRemote` đọc chuẩn cả v1 phẳng lẫn `2026-12-v2` (`options` + `de_xuat_nhanh.re_nhat`/`can_bang`), bảo đảm vượt `moneyCheck: true` của `core/gate-decide.js`.
4. **Đèn Đỏ giá cước sống:** Chưa bật `OZ_RATES_URL` trên máy chủ thật trước khi CEO duyệt đổi bảng giá tĩnh nội bộ (`25 kg` QC→HN: `641.250 đ`) sang biểu cước `oz-freight-api` v2 (`1.852.000 đ` gồm khai HQ chính ngạch).
