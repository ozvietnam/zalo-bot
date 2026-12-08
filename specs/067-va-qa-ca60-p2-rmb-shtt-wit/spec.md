# Spec 067: Vá 2 P2 + 2 P3 theo báo cáo tái kiểm QA Ca 60

- **Báo cáo nguồn:** `oz/oz-kiem-dinh` (`ozvietnam/oz-kiem-dinh @ de5c722`, `reports/2026-12-09-ca60-tai-kiem-zalo-bot-spec066-cb68eb0.md`)

## Yêu cầu bắt buộc
1. **`[ZALO-066-P2-01]` (`core/khach-api-adapter.js:24`) Lọc cả dạng viết dính số `500RMB`, `RMB500`, `300CNY`, `200NDT` & `"¥1200"` trọn cụm:**
   - Mở rộng `ERP_VAL_RE` bỏ cản biên số ở các mã tiền tệ chữ cái (`rmb`, `cny`, `ndt`, `nhân dân tệ`, `人民币`) nhưng giữ biên không chữ `(?<![\p{L}])...(?![\p{L}])` để không bắt nhầm từ tiếng Anh/Việt bình thường; đồng thời tiêu thụ trọn cụm `\d+(?:[.,]\d+)*` sau `¥`/`￥` để `"¥1200"` → `"[ngoai-te]"` (không sót `"200"`).
   - Giữ đúng `267` dòng và `TRUONG_CAM_ERP_CHUAN.size === 6`.
2. **`[ZALO-066-P2-02]` (`core/quyen-wit.js:6,21`) Khóa câu đùa khi gặp nhãn hiệu/SHTT & bỏ câu nhạy cảm ở `wit-luong-xanh`:**
   - Mở rộng `RISK_TEXT_RE` bắt `nhan hieu`, `thuong hieu`, `bao ho doc quyen`, `so huu tri tue` và các thương hiệu phổ biến (`gucci`, `louis vuitton`, `chanel`, `hermes`, `dior`, `prada`, `rolex`, `nike`, `adidas`, `puma`, `apple`, `iphone`, `samsung`, `sony`, `honda`, `yamaha`, `dyson`, `vinfast`, `xiaomi`) để `witLevel = 0`.
   - Đổi `wit-luong-xanh` (`core/quyen-wit.js:6`), bỏ cụm `"luồng xanh"` / `"tiền cà phê đứng chờ cảng"`.
   - Giữ đúng `145` dòng (`<= 160`).
3. **`[ZALO-066-P3-01/02]` Thoát `hs_lookup` cho `"thôi ạ"`/`"không cần nữa"` & dọn trạng thái wiki:**
   - `core/receptionist-brain.js:238` bổ sung `thoi(?:\s+(?:a|nha|nhe|di))?|khong\s+can(?:\s+nua)?|tam\s+dung|bo\s+qua|huy\s+yeu\s+cau` (giữ `258` dòng).
   - Đồng bộ `docs/wiki/tien-do.md`, `docs/wiki/log.md`, `docs/wiki/an-toan.md`, `docs/ROADMAP.md` (`PR #383 @ cb68eb0` + `Spec 067`).
