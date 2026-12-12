# Plan 073 — Cách repo `zalo-bot` nhận việc tìm khách Facebook

> 2026-12-12 · commit đọc: `e4d26e1` · **Anh Thắng đã chốt 12/12/2026 11:00: `zalo-bot` nhận cả phần quét Facebook.** Chi tiết kỹ thuật vẫn chờ văn phòng phân tích.

## 1. Chia việc theo sứ mệnh 4 repo

`docs/su-menh-4-repo.md` ghi `zalo-bot` là **tư vấn, hỏi đáp qua bot**; thu thập và phân loại tri thức là việc của `content-factory`.
Anh Thắng chọn giao cả phần quét cho `zalo-bot` (12/12/2026), dù sứ mệnh ghi thu thập thuộc `content-factory`. Chia việc như sau:

| Phần việc | Thuộc | Lý do |
|---|---|---|
| Đón khách khi họ nhắn lại qua Fanpage, Zalo OA, web và trả lời mã HS, thuế, thủ tục | **`zalo-bot`** (đã có: `channels/messenger.js`, `channels/zalo-oa.js`, `packs/hs/`) | Đúng sứ mệnh |
| Gắn nguồn "đến từ bài Facebook X" cho khách khi họ nhắn | **`zalo-bot`** qua `core/khach-api-adapter.js:99` (kênh `facebook` → `messenger_fanpage`, `core/khach-api-adapter.js:16`) gọi phễu M9 của `oz-khach-api` | Theo dõi tỷ lệ chuyển đổi |
| Soạn nháp lời chào có số liệu Cổng OZ để người duyệt | **`zalo-bot`** (dùng lại não và công cụ gói `hs`) | Cùng tri thức với bot |
| Quét bài Facebook bằng Chrome, lọc, chấm điểm | **`zalo-bot`** | Anh Thắng chốt 12/12/2026; nên ghi ngoại lệ này vào `docs/su-menh-4-repo.md` của cả bốn repo |
| Kho khách và trạng thái phễu | `oz-khach-api` (M9, bảng `khach_co_hoi_mxh`) | Một nơi lưu, có RLS và hạn giữ 90 ngày |

## 2. Thiết kế đề xuất cho phần quét

1. **Quét chỉ đọc bằng addon Chrome** theo khuôn Spec 008 (`addon/tab-pool.js`, `addon/driver.js`). Cần thêm quyền host `facebook.com` vào `addon/manifest.json:11`; đây là vùng nhạy cảm, phải người duyệt.
2. **Lọc bằng luật** (bộ Q/P/S ở `ban-giao/kinh-nghiem.md` mục 4), không tốn AI.
3. **Chấm điểm cả lô một lần** qua hàng đợi AI Studio của Spec 008 (miễn phí), trả JSON: chủ hàng thật?, mặt hàng, nhóm khách A–E, điểm, lý do.
4. **Đẩy lô** vào `POST /api/v1/khach/co-hoi-mxh` của `oz-khach-api` (tối đa 50 bài/lô, tự khử trùng theo vân tay bài).
5. **Không có đường gửi ra Facebook.** Bản nháp chỉ hiện cho người duyệt. Mọi tin gửi khách vẫn chỉ đi qua `core/gate.js:15` (Hiến pháp I, II).

## 3. Không làm

| Không làm | Lý do |
|---|---|
| Tự bình luận, nhắn tin, mời vào nhóm | Khoá tài khoản cá nhân; Hiến pháp II |
| Cào số điện thoại, Zalo từ bình luận | Luật 91/2025/QH15; Hiến pháp IX |
| Bảng khách thứ hai trong SQLite của bot | Đã có M9 bên `oz-khach-api` |
| Dùng công cụ cào trả phí hoặc API Meta | Tốn tiền; Meta đã bỏ API đọc nhóm |
| Thêm dependency | `AGENTS.md`, Hiến pháp VI |

## 4. Tệp trong spec này

Ngoài `spec.md`, `plan.md`, `tasks.md`, thư mục `ban-giao/` chứa hai tệp bàn giao tri thức (báo cáo, kinh nghiệm). Lý do: đây là spec nhận việc, tri thức cần đi kèm để người nhận không phải hỏi lại.
