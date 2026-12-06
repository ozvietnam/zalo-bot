# Đặc tả Spec 056 — Tổng hợp & Kế thừa Di sản Người Tiền Nhiệm (`bot-zalo`, `Bùi Tâm`, Fanpage `fange`, `Hermes`)

## 1. Bối cảnh
Người tiền nhiệm đã xây dựng hệ sinh thái chăm sóc khách hàng ban đầu gồm `bot-zalo` (thiết kế thực tế cho nền tảng Zalo Bot thiếu nút bấm và tách 6 mặt trận vào `zalo-bot`), nhân vật trực tuyến **Bùi Tâm**, bộ quy tắc thực chiến Fanpage **CSKH trên fange** (`v1.45.0`) và các sổ tay thực chiến **Hermes** (`chân dung khách`, `xử lý phản đối`, `sáu thông tin báo giá`, `xử lý icon/nhãn dán`). Một phần kiến trúc đã vào `zalo-bot` từ Spec 001–055, nhưng vẫn còn các mảnh vận hành thực địa cốt lõi chưa được tích hợp thành code chạy thật.

## 2. Đối chiếu thừa kế (Đã có vs Bổ sung tại Spec 056)

| Nguồn tiền nhiệm | Phần `zalo-bot` đã có | Khoảng trống cần tích hợp ở Spec 056 |
|---|---|---|
| `bot-zalo` / `OZV-1527` | Menu số `0–3` (`MENU_SO_0_3`), 6 kênh (`web-chat`, `zalo-bot`, `zalo-oa`, `messenger`, `zalo_personal`, `fb_personal`), 4 nấc CSKH | Giữ nguyên, đồng bộ tài liệu đối chiếu & trạng thái kế thừa |
| Nhân vật **Bùi Tâm** | Chưa có trong `core/quyen-persona.js` (mới có `QUYEN_PERSONA`) | Thêm `BUI_TAM_PERSONA`, `BUI_TAM_STYLE_RULES`, `PERSONA_PRESETS['bui-tam']` & kích hoạt chuẩn khi kênh là Fanpage Messenger hoặc tài khoản cấu hình `bui-tam` |
| Kênh **Fanpage (`fange`)** | `channels/messenger.js` & `core/human-detector.js` đã bắt `is_echo` nhưng hễ không khớp `appId`/`outbox` là khóa `human` 2 giờ | Sửa 4 lỗi thực địa: (1) lọc banner hệ thống / `AUTO_REPLY` của Meta (`PHÒNG-NGƯỜI-GIẢ`), (2) `ĐẾM=0 ⇒ IM` với sự kiện chỉ gồm banner bình luận Meta, (3) nhận diện cửa sổ 24 giờ Meta (`code=10`/`subcode=2018278` -> `tamThoi=false`), (4) phản hồi ấm áp cho `[nhãn dán]`/`👍` & không gửi STK ngân hàng trực tiếp trên Fanpage Messenger ở Nấc 4 |
| Sổ tay **Hermes** | `core/triage-router.js` phân 4 làn + `AgentBriefingCard`; `oz-cortex-sach.json` có 182 thẻ | Bổ sung nhận diện thụ động chân dung (`DN_BAN`/`CA_NHAN`/`CHUA_RO`), 6 mẫu đồng điệu phản đối, cấm câu hỏi cấm (`dùng hay bán`, `ngân sách`) và 8 thẻ thực chiến `cf-hm-201-01..08` nâng tổng lên `190` thẻ (`phienBan: "2.3.0"`) |

## 3. Yêu cầu hiến pháp bắt buộc
- `0` package runtime ngoài (`Node >= 22.13`), `0` tự gửi tin (chỉ `core/gate.js` gửi — Điều I).
- Bảo toàn 100% cơ chế nhường người thật gõ tay (Điều II) và `moneyCheck` / `allVerifiedNumbers()` (Điều III).
- Giữ nghiêm các trần dòng đã khóa bởi test (`packs/cskh/router.js <= 218`, `core/receptionist-brain.js <= 258`, `services/webchat-demo/neural-wiring.js === 199`, `core/oz-cortex-adapter.js < 174`, `core/triage-router.js < 240`, `core/hermes-cskh-playbook.js < 180`, `core/knowledge/oz-cortex-sach.json < 100`).
- `0` IP nội bộ (`192.168.*`), `0` SĐT cá nhân/cũ (chỉ dùng `DEFAULT_HOTLINE` / `config.hotline`), `0` dữ liệu khách thật, `0` ký tự CJK trong kho Cortex sạch.
