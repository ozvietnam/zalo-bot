# Spec 073 — Tiếp quản việc tìm khách ủy thác trên Facebook

> Bàn giao ngày 2026-12-12 · đọc code ở commit `e4d26e1` · người bàn giao: trợ lý Claude của anh Thắng (luồng "Tìm khách tiềm năng trên Facebook cho dịch vụ OZ", 11–12/12/2026).
> Trạng thái: **Mở, chờ văn phòng nhận việc.** Anh Thắng đã chốt 12/12/2026: `zalo-bot` nhận cả phần quét Facebook. Spec này mới là bàn giao tri thức, chưa có dòng code nào.

## 1. Vì sao có spec này

Anh Thắng giao (12/12/2026): "Gom kinh nghiệm và báo cáo… chuyển cho repo zalo bot cho bạn ấy tiếp quản."
Từ 11/12, trợ lý Claude chạy thử vòng **tìm khách có nhu cầu ủy thác nhập khẩu hàng Trung Quốc trên Facebook**:
quét bài, lọc, chấm điểm, soạn lời chào để anh duyệt. Repo này nhận lại toàn bộ kinh nghiệm để vận hành tiếp và tự động hoá phần nào đúng sứ mệnh.

## 2. Đọc theo thứ tự

| # | Tệp | Nội dung |
|---|---|---|
| 1 | `ban-giao/bao-cao-chay-thu.md` | Đã làm gì, đo được gì, số khách theo ngày, việc đang dở |
| 2 | `ban-giao/kinh-nghiem.md` | Câu tìm thắng/thua, nhóm nên theo dõi, bộ lọc, chấm điểm, 5 nhóm khách, mẫu trả lời, lỗi kỹ thuật đã gặp |
| 3 | `plan.md` | Đề xuất cách repo này nhận việc, phần nào làm, phần nào không |
| 4 | `tasks.md` | Danh sách việc đề xuất, chưa ai nhận |

## 3. Kết quả cốt lõi (đọc 30 giây)

1. Khách thật **không** viết "ủy thác nhập khẩu". Họ viết "cần tìm đơn vị làm thủ tục hải quan…", hỏi "hóa đơn đầu vào", "hàng 1688 có bị tính là không nguồn gốc". Tìm theo tên dịch vụ chỉ ra bài quảng cáo.
2. Khách B2B nằm ở **nhóm hỏi đáp thủ tục hải quan**; nhu cầu ủy thác tiềm ẩn nằm ở **nhóm nhà bán và nhóm thuế hộ kinh doanh**. Nhóm vận chuyển hàng Trung Quốc gần như toàn bài chào hàng (0/21 câu hỏi).
3. Tỷ lệ khách thật trên bài đọc được: tốt nhất khoảng 11/30 với câu "cần tìm đơn vị làm thủ tục hải quan"; trung bình 2/15.
4. Chạy thử 11–12/12: **21 khách** vào bảng theo dõi (chi tiết ẩn danh ở báo cáo). Chưa gửi bình luận hay tin nhắn nào.
5. Lời chào chỉ nổi bật khi có **một dữ kiện chuyên môn đúng mặt hàng** (mã HS, thuế, giấy phép) lấy từ Cổng OZ. Đây là lợi thế của OZ so với hàng trăm bình luận "inbox em".

## 4. Luật bắt buộc khi tiếp quản (giữ nguyên từ luồng cũ)

| Luật | Lý do |
|---|---|
| Không tự động bình luận, đăng bài hay nhắn tin trên Facebook. Mọi bản nháp chờ anh Thắng duyệt từng bản | Tài khoản cá nhân của anh dễ bị khoá; hợp Hiến pháp II "khách im thì máy im" |
| Không cào số điện thoại, Zalo từ bình luận; không mua danh sách data seller; không nhắn hàng loạt | Luật 91/2025/QH15 về bảo vệ dữ liệu cá nhân; rủi ro khoá tài khoản |
| Không dùng nhiều tài khoản phụ | Nhóm cấm, Facebook khoá |
| Không hứa "xuất hóa đơn" tách khỏi tờ khai và hàng thật | Rủi ro mua bán hóa đơn |
| Không nhận hàng nghi vi phạm sở hữu trí tuệ | Bị giữ hàng, mất uy tín |
| Repo công khai: không đưa tên khách, link bài, số điện thoại, id bảng tính vào repo | `CONTRIBUTING.md` và Hiến pháp IX |

## 5. Tiêu chí nghiệm thu khi văn phòng nhận việc

- Văn phòng xác nhận phạm vi (mục 2 `plan.md`) và người nhận bước hỏi nhu cầu, báo giá.
- Có một nơi lưu khách duy nhất: bảng `khach_co_hoi_mxh` của `oz-khach-api` (M9, PR #22 bên repo đó), không thêm bảng thứ hai trong repo này.
- Mỗi lượt quét để lại số liệu: số bài đọc, số khách mới theo hạng, câu tìm nào ra khách.
- Không có đường code nào gửi bình luận hay tin nhắn Facebook ra ngoài `core/gate.js`.
