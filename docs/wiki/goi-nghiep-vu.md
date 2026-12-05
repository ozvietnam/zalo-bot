# Gói nghiệp vụ và Cổng OZ
> Cập nhật: 2026-12-05 · commit: b56ea5c
> Cập nhật: 2026-11-24 · commit: 0057d5c

Trang này nói về **gói** (pack) — đơn vị nghiệp vụ của bot — và về **Cổng OZ**, nơi mọi tri thức nghiệp vụ nằm.

Xem thêm: [Tổng quan](tong-quan.md) · [Kiến trúc](kien-truc.md) · [Luồng tin nhắn](luong-tin-nhan.md) · [An toàn](an-toan.md) · [Tiến độ](tien-do.md)

## 1. Gói là gì

- Gói gom logic nghiệp vụ: biết hỏi Cổng OZ câu gì, biết dựng câu trả lời thế nào.
- Gói **không** gửi tin khách. Gói chỉ trả về dữ liệu cho lõi.
- Repo hiện có một gói nghiệp vụ: tra cứu hải quan, nằm ở thư mục `packs/hs/`.
- Danh sách gói con nằm trong biến `PACKAGES` (`packs/hs/packages.js:142`).

Lõi không biết gói làm gì. Lõi chỉ lọc gói theo đối tượng người dùng và theo công cụ Cổng có sẵn, rồi hỏi từng gói theo thứ tự ưu tiên (`core/registry.js:38`, `core/registry.js:47`).

## 2. Danh mục 7 gói tra cứu hải quan

| Số | Gói | Id | Công cụ Cổng OZ (tên hàm thật) | Khách gửi | Đặc biệt |
|---|---|---|---|---|---|
| 1 | 🔎 Phân loại mã HS | `phan-loai` | `phan_loai_hs`, `bo_sung_du_kien`, `so_tay_questions` (gọi thêm, miễn phí) | tên hàng, chất liệu, công dụng, thông số | Chạy nền, bot không chờ (`packs/hs/packages.js:179`). Thiếu dữ kiện thì bot hỏi lại khách (`packs/hs/packages.js:215`) |
| 2 | 💰 Thuế & thủ tục nhập khẩu | `thue-thu-tuc` | `tra_thue`, `tra_thu_tuc_nhap_khau`, `tim_ma_hs` | mã HS, thêm nước xuất xứ | Gõ tên hàng thì dùng `tim_ma_hs` để tìm mã trước (`packs/hs/packages.js:262`) |
| 3 | 📝 Viết mô tả khai báo | `mo-ta` | `sinh_mo_ta_khai_bao` | mã HS, tên hàng, thương hiệu, model | Dùng lại mã vừa phân loại |
| 4 | ✅ Kiểm tra mô tả / tờ khai | `kiem-tra` | `soat_to_khai`, `kiem_ma_to_khai` | mã HS, mô tả, xuất xứ | "Kiểm sâu" thì chuyển sang `kiem_ma_to_khai` và chạy nền (`packs/hs/packages.js:319`) |
| 5 | ⚖️ Pháp luật hải quan | `phap-luat` | `tra_hieu_luc_van_ban`, `tra_chu_giai`, `tra_tien_le` | số hiệu văn bản, mã HS, mô tả | Cần có **ít nhất một** trong ba công cụ thì mới hiện (`packs/hs/packages.js:338`) |
| 6 | ®️ Sở hữu trí tuệ (nhãn hiệu) | `shtt` | `kiem_tra_shtt` | nhãn hiệu, thêm mã HS, xuất xứ | Trừ điểm vào tài khoản Cổng của công ty |
| 7 | 📄 Hồ sơ giải trình mã HS | `giai-trinh` | `soan_ho_so_giai_trinh` | mã đã khai, mã Hải quan áp, mô tả, lý do | Trừ điểm vào tài khoản Cổng của công ty |

Hai cột khác nhau, đừng lẫn:

- **Công cụ bắt buộc** — trường `congCu` trong từng gói (`packs/hs/packages.js:146`). Thiếu công cụ này thì gói không hiện với khách.
- **Công cụ gọi thêm khi chạy** — code gọi có điều kiện qua hàm `has(ctx, ...)`. Cổng không có thì bỏ mục đó, bot vẫn trả lời được.

### Câu hỏi lại lấy từ nguồn chung, không tự dựng (issue #177 mục 1)

Khi gói 1 thiếu dữ kiện, câu hỏi cho khách đi theo **thứ tự ưu tiên** ở `packs/hs/so-tay-hoi.js` (`hoiLaiUuTien`):

1. `so_tay_questions` của Cổng — công cụ **MIEN_PHI** (0 điểm), chỉ gọi khi đã có mã ứng viên **≥6 chữ số** (mã 4 số chỉ cho câu chung), hạn giờ riêng 6 giây.
2. Regex cũ ở `packs/hs/dien-cho-thieu.js` — **dự phòng**: Cổng lỗi / hết giờ / trả rỗng thì rơi về đây, bot vẫn hỏi, không im lặng và không bịa câu (Điều II, III).

Cả hai nguồn đều qua `gomCau` của `packs/hs/ky-luat-hoi.js` → tối đa 3 câu trong MỘT tin, và bỏ câu hỏi về điều khách đã nêu (khoá đã trả lời được đẩy vào `facts` để Cổng không hỏi lại).

Nhánh thứ ba cũ (`cauHoiTuHoSo` đọc `hoSo.ketLuan.cauHoi`, mục 6 của #177) **đã xoá ở OZV-782**: `hoSoRong()` (`packs/hs/ho-so.js:32`) không có khoá `ketLuan` cũng không có `maHs` và không chỗ nào trong repo ghi hai khoá đó vào hồ sơ, nên nhánh này chưa từng chạy. Câu hỏi thật của Cổng tới khách bằng đường khác và đang chạy đúng: `packs/hs/render.js:431` + `:451` đọc `top.hoi` / `kq.nextAction.questions` khi trạng thái là `CAN_DU_KIEN`/`NEED_FACTS`.

**Cờ `hoiThuocTinh`** do chính nhánh hỏi khai, suy từ **đại lượng** câu đang hỏi (`m.dai` ∩ `DAI_THUOC_TINH` của `packs/hs/cau-hoi-khach.js`), **không** suy từ `loai` của Cổng: `loai` chỉ nhận `DONG_BIEU` | `CONG` | `TT39` — nó nói câu này để chọn dòng biểu / công / Thông tư 39, không nói câu hỏi thuộc tính hay hỏi tên. So `loai === 'thuoc_tinh'` (PR #228) là so với một chữ chỉ có trong fixture test ⇒ trên đường thật cờ luôn `false` ⇒ `packs/hs/doc-tra-loi.js` đọc câu đáp chất liệu thành TÊN MÓN MỚI và tên hàng khách đã gõ rụng khỏi tin gửi Cổng (hồi quy OZV-782, cùng lớp với PR #213).

Phiên cũ không có cờ thì `laHoiThuocTinh` suy từ `thieu`, và phép suy đó đọc **`DAI_SUY_TU_THIEU`** — hẹp hơn `DAI_THUOC_TINH` đúng phần thông số (`congSuat`, `dienAp`), dẫn xuất ngay trong `packs/hs/cau-hoi-khach.js` chứ không gõ lại. Lý do phải hẹp: nhánh **hỏi TÊN** ở `packs/hs/dien-cho-thieu.js` cũng xin kèm công suất/điện áp, nên `thieu: ['congSuat','dienAp']` trơ **không** phân biệt được hai nhánh; đoán bừa về phía thuộc tính là nối hai tên hàng lại ("máy sấy thực phẩm máy sấy công nghiệp", ca `[#213-13]`). Nhánh hỏi THẲNG công suất/điện áp đã khai cờ tường minh rồi, không nhờ tới phép suy này.

**Khoá Cổng lạ ⇒ tính là thuộc tính (OZV-791).** Bảng `KHOA` trong `packs/hs/so-tay-hoi.js` là danh sách gõ tay ~25 khoá; Cổng thêm một khoá câu hỏi mới (ví dụ `mau_sac_vo`) là việc bình thường và không ai báo repo này. Khoá lạ ⇒ `m.dai` **rỗng**, tức ta **không biết** câu đó hỏi gì — và "không biết" không được kết luận thành "đây là câu hỏi TÊN món", vì cờ `false` tường minh làm `laHoiThuocTinh` tin ngay rồi tên hàng rụng y như OZV-782. Nên `m.dai` rỗng tính là **thuộc tính**: Cổng chỉ hỏi khi đã có mã ứng viên ≥6 số, nghĩa là nó đang xin thêm dữ kiện của **đúng món đó**; nhánh hỏi và xác nhận TÊN nằm ở `packs/hs/dien-cho-thieu.js`, không qua tệp này. Sai về phía giữ tên thì tệ nhất là tên hàng mang thêm chữ khách vừa đáp ("van bi xanh lam") — Cổng vẫn thấy món thật; sai về phía kia thì mất hẳn tên mà mã + thuế in ra vẫn trông như thật (Điều III, Điều VIII).

**Đo bằng SỐ trên khoá THẬT của Cổng (OZV-795).** `packs/hs/test/soat-795-moi-khoa-cong.test.mjs` chạy **123 khoá** — 14 `DONG_BIEU` + 5 `CONG` + 102 `TT39` (fixture `packs/hs/test/khoa-cong-that.mjs`, chép từ repo công khai `hs-code-api`) + 2 khoá lạ — qua đường thật, mỗi khoá một ca. Cộng ca fixture và ca Cổng hỏi nhiều khoá một lượt là **125 ca, nay xanh cả, 0 `todo`**.

Bản đầu (PR #232) có **4 khoá VẪN rụng** tên hàng: `cong_suat`, `dien_ap` (`DONG_BIEU`) và `power`, `voltage` (`TT39`). Chúng CÓ trong bảng `KHOA` nên `m.dai` không rỗng, mặc định an toàn của OZV-791 không che tới; chúng quy về `congSuat` / `dienAp` mà hai đại lượng này thiếu trong `DAI_THUOC_TINH` ⇒ `hoiThuocTinh: false` tường minh ⇒ tên hàng rụng y như OZV-782 (lần thứ TƯ của cùng lớp lỗi: #213 → OZV-782 → OZV-791 → OZV-799). **OZV-799 thêm `congSuat` + `dienAp` vào `DAI_THUOC_TINH`** và **bỏ hẳn** danh sách `DANG_DO` trong tệp test — đừng dựng lại nó: khoá nào rụng tên hàng về sau phải làm **đỏ** cổng, không treo `todo` cho im.

Rà cả 28 mục của `KHOA`: chúng quy về đúng bảy đại lượng (`chatLieu`, `quyCach`, `congDung`, `kichThuoc`, `dungTich`, `congSuat`, `dienAp`) — `DAI_THUOC_TINH` nay phủ cả bảy, không còn mục nào ngoài.

### Câu hỏi tách mã card mạng 8471.80.10 vs 8517.62.43 (Phương án 1 OZV-1527 / OZV-2082)

Khi khách hỏi tự do về `"card mạng"`, `"card điều khiển máy tính"`, `"bộ thích ứng máy tính"` mà chưa nêu rõ thiết bị dùng để kết nối mạng LAN/WAN (cổng RJ45, cáp quang) hay chỉ gắn điều khiển nội bộ trong máy tính (như card RAID, điều khiển ổ cứng PCIe/SAS), nhánh 2c ở `packs/hs/dien-cho-thieu.js:171` gọi `hoiCardMang` (`packs/hs/nhanh-hoi-hang.js:127`) để hỏi đúng 1 câu tách mã `CAU_HOI_CARD_MANG` (`packs/hs/nhanh-hoi-hang.js:42`) nhằm phân định cặp mã `8471.80.10` và `8517.62.43` với cờ `hoiThuocTinh: true` (`packs/hs/nhanh-hoi-hang.js:134`).

- Nếu mô tả hoặc hồ sơ mạch đã có dấu hiệu phân biệt LAN/WAN hay điều khiển nội bộ (`coPhanBietCardMang`, `packs/hs/nhanh-hoi-hang.js:54`) thì không hỏi lại.
- Nếu đã hỏi đủ 2 vòng hoặc khách nói `"cứ tra đi"` thì áp giả định mặc định tại `giaDinhNhomHang` (`packs/hs/nhanh-hoi-hang.js:70-72`).

### Cảnh báo giấy phép tin đầu, menu số `0–3` và phím tắt sau phân loại (Phương án 1 OZV-1527 / OZV-2019, OZV-2081, OZV-2092)

1. **Cảnh báo giấy phép kèm số hiệu `CON_HIEU_LUC` và thời gian cấp phép ngay tin đầu (UX-02 / OZV-2092):**
   - `canCuChinhSach` (`packs/hs/can-cu.js:117`) đọc cả `policyLines` lẫn mảng `giayPhep` từ kết quả `tra_thu_tuc_nhap_khau` (`packs/hs/can-cu.js:146-158`), giữ trường `thoiGianCap`/`thoiHanCap` và chỉ đánh dấu `dung: true` khi văn bản có `tinhTrang === 'CON_HIEU_LUC'` (`packs/hs/can-cu.js:158`).
   - `renderPhanLoaiGiongQuyen` gọi `chonCanhBaoChinhSach` (`packs/hs/giong-quyen.js:51`, `packs/hs/giong-quyen.js:128-145`) để dựng dòng `• Lưu ý:` kèm số hiệu văn bản còn hiệu lực và thời gian cấp phép ở cuối dòng (nâng trần cắt lên 140 ký tự tại `packs/hs/giong-quyen.js:107-115`), không tự bịa khi Cổng không trả (`docs/hop-dong/luat-ung-xu.md:53`).
2. **Menu số `0–3` cuối tin Giọng Quyên (OZV-2019):**
   - Cuối tin kết quả phân loại Giọng Quyên gắn hằng `MENU_SO_GIONG_QUYEN` (`packs/hs/giong-quyen.js:16`, `packs/hs/giong-quyen.js:118`) ngay trước dòng cảnh báo gợi ý tham khảo, tổng độ dài tin vẫn ≤ 7 dòng. Từ OZV-2326 dòng menu này chỉ render khi cờ `MENU_SO_0_3` bật (mặc định TẮT, khai báo ở `core/config.js:95`); phím `0–3` vẫn nhận bình thường vì dựa phiên (`packs/hs/luong-chu.js:138`).
3. **Nhận phím tắt số trần `0–3` sau phân loại (OZV-2081):**
   - Trong `textFlow`, biến `soTran` (`packs/hs/luong-chu.js:138`) chỉ khớp khi tin khách là đúng một chữ số trần `/^[0-3]$/` (không bắt nhầm `"1 gói"`, `"chọn 2"`):
     - Gõ `"1"` hoặc `"2"` khi phiên vừa có mã HS (`s.last?.maHs`) → chạy ngay Gói 2 (`thue-thu-tuc`) cho mã vừa tra (`packs/hs/luong-chu.js:156-164`).
     - Gõ `"3"` khi phiên vừa có mã và tên hàng (`s.last?.maHs` và `s.last.tenHang`) → chạy ngay Gói 3 (`mo-ta`) cho mã vừa tra (`packs/hs/luong-chu.js:162-164`).
     - Gõ `"0"` ở chế độ tự động (`s.goi == null`) khi vừa có kết quả phân loại (`s.banDayDuPhanLoai || s.last?.maHs`) → trả `handoff: { reason: 'khach-chon-0-gap-nhan-vien' }` qua `result()` (`packs/hs/luong-chu.js:148-151`, `packs/hs/flow-turn.js:60`, `packs/hs/flow-turn.js:75`); khi đang ở trong một gói cụ thể (`s.goi != null`) thì `"0"` vẫn đưa về chế độ tự động (`packs/hs/luong-chu.js:152-154`).

### Gói nào đang hiện với khách

Danh sách công cụ Cổng được đọc 1 lần rồi cache. Hàm `availablePackages` lọc các gói đủ công cụ bắt buộc (`packs/hs/packages.js:413`). Nếu chưa lấy được danh sách công cụ, bot tạm coi như mọi gói đều có (`packs/hs/packages.js:414`).

Kết quả: Cổng OZ thêm công cụ mới thì bot dùng được ngay, không phải sửa phần kết nối.

## 3. Cổng OZ (MCP)

Cổng OZ là nơi giữ tri thức nghiệp vụ: mã HS, thuế suất, thủ tục, giá, bảng cước. Bot **không** nhúng tri thức này vào code. Nguyên tắc này nằm ở Hiến pháp điều V, xem [An toàn](an-toan.md).

Giao thức: MCP (Model Context Protocol) — cách để bot gọi công cụ của một máy chủ khác. Client nằm ở `core/mcp.js`.

| Nội dung | Chi tiết | Chỗ |
|---|---|---|
| Giao thức | Streamable HTTP + JSON-RPC 2.0 | `core/mcp.js:1` |
| Địa chỉ mặc định | `https://mcp.uythacnhapkhau.com/mcp` | `core/mcp.js:8` |
| Xác thực | Gửi token qua header; mặc định `Authorization: Bearer <token>` | `core/mcp.js:28` |
| Bắt tay | `initialize` → lưu `Mcp-Session-Id` → `notifications/initialized` | `core/mcp.js:77`, `core/mcp.js:82` |
| Liệt kê công cụ | `tools/list`, cache 10 phút | `core/mcp.js:96`, `core/mcp.js:13` |
| Gọi công cụ | `tools/call`, hết giờ sau 150 giây | `core/mcp.js:108` |
| Phiên hết hạn | Tự khởi tạo lại một lần rồi thử lại | `core/mcp.js:60` |

Ghi chú vận hành:

- Tên biến môi trường: `OZ_MCP_URL`, `OZ_MCP_TOKEN`, `OZ_MCP_AUTH_HEADER`. Xem [Triển khai và vận hành](trien-khai-van-hanh.md).
- Kết quả Cổng trả về có thể là JSON hoặc luồng sự kiện; client tự bóc ra phần dữ liệu (`core/mcp.js:129`, `core/mcp.js:134`).
- Tri thức nghiệp vụ nằm ở Cổng, không nằm ở prompt. Xem [Não AI](nao-ai.md).

## 4. Thêm gói mới

Từ 07/11/2026 (T016) chỉ còn **một** cách: thêm gói vào lõi. Thư mục `lib/` đã bị xoá hẳn nên
đường "làm tạm" cũ không còn tồn tại (xem [Kiến trúc](kien-truc.md) và [Tiến độ](tien-do.md)).

### 4.1. Thêm gói mới vào lõi

1. Tạo thư mục `packs/<id>/`, trong đó có tệp index.js xuất một đối tượng gói mặc định.
2. Khai báo các trường theo hợp đồng gói (`specs/001-nen-tang-chung/contracts/pack.md:8`):
   - `audience`: `'public'` (khách) hoặc `'staff'` (nhân viên) (`specs/001-nen-tang-chung/contracts/pack.md:12`).
   - `moneyCheck`: `true` để cửa gửi từ chối tin có số tiền không có bằng chứng (`specs/001-nen-tang-chung/contracts/pack.md:13`).
   - `requiresTools`: công cụ Cổng tối thiểu; thiếu thì gói bị ẩn (`specs/001-nen-tang-chung/contracts/pack.md:14`).
   - `priority`: số lớn được hỏi trước (`specs/001-nen-tang-chung/contracts/pack.md:15`).
   - `match`: hàm trả `true` nếu gói nhận tin này.
3. Hàm `handle` trả về `replies`, `evidence`, `jobs`, `handoff`, `labels`, `interests`. Gói **không** tự gửi tin (`specs/001-nen-tang-chung/contracts/pack.md:21`).
4. Không cần đăng ký thủ công: lõi tự nạp mọi thư mục con có tệp index.js (`core/registry.js:9`).

### 4.2. Thêm gói con trong gói hải quan

Thêm một mục vào mảng `PACKAGES` trong `packs/hs/packages.js:142`, mỗi mục có số, tên, công cụ Cổng, mẫu đầu vào và hàm chạy gói. Gói con được liệt kê cho khách qua `menuText` (`packs/hs/packages.js:424`).

### 4.3. Ràng buộc chung

- Mỗi tệp dưới 300 dòng; không thêm thư viện ngoài (Hiến pháp điều VI).
- Gói không được tự gửi tin, không được tự quyết định trả lời khách.
- Không nhúng tri thức nghiệp vụ vào code của gói.

## 5. Xem thêm

- [An toàn](an-toan.md) — điều III (số tiền do code tra) và điều V (tri thức một nhà).
- [Não AI](nao-ai.md) — não chọn gói và soạn câu trả lời.
- [Luồng tin nhắn](luong-tin-nhan.md) — gói được gọi ở bước nào.
- [Kiểm thử](kiem-thu.md) — cách kiểm một gói mới.
