# Báo cáo chạy thử tìm khách Facebook (11–12/12/2026)

> Bàn giao 2026-12-12. Số liệu đo bằng Chrome đã đăng nhập Facebook của anh Thắng (máy Mac), chế độ chỉ đọc.
> Danh sách khách đầy đủ (có tên, link bài) nằm ở bảng tính riêng tư "Khách FB – OZ tìm khách Facebook (chạy thử)" của anh Thắng, **không** đưa vào repo công khai. Bảng dưới đã ẩn danh.

## 1. Dòng thời gian

| Ngày | Việc | Kết quả |
|---|---|---|
| 11/12 | Anh Thắng gửi một bài hỏi nhập lốp ô tô trong nhóm LOGISTICS VIETNAM, nhờ trợ lý tìm khách cho dịch vụ OZ | Hồ sơ loại bài là khách, từ khoá, nơi theo dõi, bản nháp lời chào đầu tiên |
| 12/12 sáng | Nghiên cứu vòng lặp, chạy thử 3 câu tìm "Bài viết gần đây" | 2/15 bài là khách thật; còn lại là quảng cáo và bài chào dịch vụ |
| 12/12 | Tăng cường: 8 câu tìm | Tìm ra "công thức": tìm theo câu chữ khách, không theo tên dịch vụ (xem `kinh-nghiem.md`) |
| 12/12 | Tập trung khách bo mạch điện tử: giải bài mã HS cho bo mạch ESP32-S3 bằng Cổng OZ | Bản nháp trả lời có mã HS, quản lý chuyên ngành, mô tả khai báo; góp ý cho bộ công cụ |
| 12/12 | Nghiên cứu nhu cầu ủy thác tiềm ẩn, đo 7 nhóm lớn | Bản đồ 11 nỗi đau, 5 nhóm khách A–E, chuỗi xử lý 9 bước |
| 12/12 | Anh Thắng chọn đăng nội dung chuyên môn từ **tài khoản cá nhân của anh** | Soạn bài đăng 1 "hóa đơn đầu vào cho hàng nhập Trung Quốc"; anh tự đăng |
| 12/12 | Theo lệnh "Tạo nhóm" của anh: lập nhóm Facebook công khai của OZ | Nhóm "Nhập Hàng Trung Quốc Chính Ngạch – Hỏi Đáp Thuế, Hóa Đơn Cho Nhà Bán"; duyệt thành viên, duyệt mọi bài, 3 câu hỏi khi xin vào, 6 nội quy. Chưa mời ai, chưa đăng bài |
| 12/12 | Thiết kế hệ thống theo dõi tệp khách; làm phễu cơ hội mạng xã hội M9 trong `oz-khach-api` | PR #22 bên `oz-khach-api` (bản nháp, CI xanh), chờ anh duyệt gộp |
| 12/12 9:24 | Lượt quét theo nhắc giờ (anh gửi "quét") | 3 câu tìm, 2 khách mới hạng C; câu "cần tìm đơn vị…" gần như đã khai thác hết bài mới |

## 2. Khách tìm được (ẩn danh, 21 dòng)

Hạng: **A** chủ hàng thật, đúng tuyến Trung Quốc, đúng dịch vụ OZ · **B** khớp một phần · **C** ngoài tuyến hoặc chỉ là nhu cầu tìm nguồn.

| Ngày đăng | Nhóm Facebook (công khai) | Mặt hàng / nhu cầu | Dịch vụ OZ khớp | Hạng |
|---|---|---|---|---|
| 10/12 | LOGISTICS VIETNAM | Lốp xe tải/bus không săm, nhập chính ngạch trọn gói (HS 4011.20.13 đã tra) | Ủy thác + vận chuyển + khai HQ + kiểm tra chất lượng | A |
| 10–11/12 | Nghiệp vụ XNK – Logistics; Thủ Tục Hải Quan – XNK | Hoa quả tươi, muốn tự đứng tên nhập | Tư vấn kiểm dịch, an toàn thực phẩm, khai HQ | A |
| 08/12 | Hỏi đáp Thủ tục hải quan – XNK – Logistics | Nước giải khát không cồn | Thủ tục, công bố an toàn thực phẩm, khai HQ | A |
| 02/12 | Thủ tục Hải quan và Hải quan điện tử | Dây chuyền sản xuất mới, khoảng 50 cont | Khai HQ, phân loại dây chuyền | A |
| 04/12 | Thủ tục Hải quan – Tư vấn pháp lý – Văn bản XNK | Bo mạch ESP32-S3, cần tư vấn HS có trả phí | Tư vấn mã HS | A |
| 06–07/12 | Cộng Đồng Nhập Khẩu Chính Ngạch Trung Quốc và 2 nhóm khác | Linh kiện thang máy | Khai HQ, vận chuyển | A |
| 07/12 | Tờ khai XNK – Thủ tục hải quan | Tấm pin năng lượng mặt trời | Khai HQ, vận chuyển | A |
| 10/12 | Giải đáp thủ tục Hải quan | Đồ bảo hộ phòng cháy chữa cháy | Kiểm tra chất lượng, khai HQ | A |
| 07/12 | LOGISTICS VIETNAM | Đinh ghim 3,8 tấn, Thượng Hải → Cát Lái | Khai HQ, LCL | B |
| 05/12 | Thủ tục Hải quan và Hải quan điện tử | Glucose, maltose syrup | Khai HQ, an toàn thực phẩm | B |
| 04/12 | Giải đáp thủ tục Hải quan | Xe nâng điện đã qua sử dụng | Khai HQ, giám định máy cũ | B |
| 05/12 | Thủ Tục Hải Quan – XNK | Thức ăn bổ sung thú cưng | Đăng ký sản phẩm | B |
| 04/12 | Vận Chuyển Quốc Tế; LOGISTICS VIETNAM | Tìm đơn vị ủy thác **xuất** khẩu | Ủy thác xuất khẩu | B |
| 11/12 | Shopee người bán | Nhập hàng SHEIN về bán Shopee | Nhập chính ngạch, kiểm tra sở hữu trí tuệ | B |
| 11/12 | Vietnam Logistics Connect | Phôi thép phế liệu từ Lào | Ngoài tuyến | C |
| 10/12 | Giải đáp thủ tục Hải quan | Hoá chất xuất đi Lào | Ngoài tuyến | C |
| 04/12 | Thủ tục Hải quan và Hải quan điện tử | Kiểm dịch chuối xuất ở Lào Cai | Ngoài tuyến | C |
| 01/12 | Giải đáp thủ tục Hải quan | Tiêu huỷ hàng nhập khẩu | Ngoài dịch vụ chính | C |
| 09/12 | Shopee người bán | Cá nhân kinh doanh có xuất hóa đơn được không | Nội dung hóa đơn đầu vào | C |
| 09/12 | Sỉ Lẻ Bánh Kẹo Tết | Tìm nguồn bánh kẹo Tết nhập khẩu, đơn lớn | Tìm nguồn + nhập chính ngạch, nhãn phụ | C |
| 07/12 | Hiệp hội Khoáng sản Việt Nam | Tìm nhà cung cấp bột vonfram (HS 8101.10) | Tìm nguồn + ủy thác | C |

Tổng: **8 A · 6 B · 7 C**. Trạng thái tất cả: "Mới thấy". Chưa bình luận, chưa nhắn ai.

## 3. Đo theo nhóm Facebook (12/12, tìm trong nhóm, 20–38 bài mỗi lần)

| Nhóm (số thành viên) | Từ tìm | Câu hỏi thật / bài đọc | Ghi chú |
|---|---|---|---|
| Chuyện Nhà Bán (414K) | "hóa đơn" | 21/35 | Dày nhất; hỏi hóa đơn đầu vào, đối chiếu doanh thu sàn |
| Chuyện Nhà Bán | "thuế" | 38 bài, phần lớn là câu hỏi | Truy thu, ngưỡng doanh thu, sàn khấu trừ thay |
| Shopee người bán (582K) | "nhập hàng" | 14/30 | Seller mới định nhập Trung Quốc |
| Thủ tục hải quan – XNK – Logistics (98K) | "nhập khẩu trung quốc" | 6/28 | Khách B2B |
| Shopee TikTok Shop Kháng nghị (696K) | "nguồn gốc" | 6/28 | "Đặt 1688 có bị tính hàng không nguồn gốc" |
| DIỄN ĐÀN THUẾ CHUYÊN SÂU (968K) | "order" | 5/36 | Người bán order, xách tay lâu năm |
| Nguồn Hàng Buôn… Tự Oder (324K) | "chính ngạch" | 3/29 | Đội chạy quảng cáo cần hàng chính ngạch |
| Vận Chuyển Hàng TQ Về VN (734K) | "chính ngạch" | **0/21** | Toàn bài chào hàng, bỏ |
| DCGR và các Ads Thủ (344K) | "nguồn hàng trung quốc" | 8/27 | Toàn hỏi tài khoản quảng cáo, không hỏi nguồn hàng, bỏ |

## 4. Việc đang dở khi bàn giao

| Việc | Ai | Trạng thái |
|---|---|---|
| Duyệt và gộp PR #22 (phễu cơ hội mạng xã hội M9) bên `oz-khach-api`, chạy migration `0008` | Anh Thắng | Chờ duyệt |
| Đăng bài giới thiệu nhóm OZ, mời thành viên đầu tiên | Anh Thắng | Chưa làm |
| Đăng bài 1 "hóa đơn đầu vào" từ tài khoản cá nhân | Anh Thắng | Bản nháp sẵn |
| Lời chào cho khách lốp ô tô và khách ESP32 | Anh Thắng duyệt | Bản nháp, chưa gửi |
| Nhắc quét 9:17 / 11:17 / 16:17 thứ Hai–thứ Bảy | Kênh chính của anh | Chạy tới 19/12/2026, tự dừng |
| Chuyển 21 khách từ bảng tính sang `oz-khach-api` | Cần máy nội bộ | Chưa làm (máy cloud không vào được mạng nội bộ) |
| Ai trong OZ nhận bước hỏi nhu cầu, báo giá, theo dõi | Anh Thắng | Chưa chốt |

## 5. Chỉ số mục tiêu 2 tuần (đặt 12/12)

| Chỉ số | Mục tiêu | Đến 12/12 |
|---|---|---|
| Khách thật A+B | ≥ 30 | 14 |
| Bình luận/tin nhắn anh duyệt gửi | ≥ 15 | 0 |
| Khách trả lời lại | ≥ 30% số đã gửi | chưa đo |
| Phiếu nhu cầu đủ 5 câu | ≥ 5 | 0 |
| Báo giá gửi | ≥ 3 | 0 |
| Hợp đồng ủy thác lô đầu | ≥ 1 | 0 |
