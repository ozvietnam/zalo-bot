# Lộ trình OZ Zalo Bot

> Lộ trình rút gọn (`<= 80` dòng / `8 KB`). Lịch sử chi tiết `Spec 001–071` lưu tại [docs/lich-su/roadmap-2026.md](lich-su/roadmap-2026.md); tiến độ đối chiếu code tại [docs/wiki/tien-do.md](wiki/tien-do.md).

## Spec nền tảng & hàng đợi mở

| Spec | Tên | Đối tượng | Giá trị / Trạng thái |
|---|---|---|---|
| **001** | Nền tảng dùng chung | Cả công ty | Khóa an toàn 9 điều, `gate.js` + `eval` (`33/33`) — **Xong** |
| **002** | Tài khoản & điểm người dùng | Khách tra cứu | Nối `oz-khach-api` (`xem_tai_khoan`, làm **sau 003**) — **Mở phần còn lại** |
| **003** | Gói CSKH bốn nấc | Khách Fanpage/Zalo | `packs/cskh/` 4 nấc + `moneyCheck: true` — **Xong nền & live** |
| **004** | Học từ người trả lời | Đội CSKH | Sinh fixture eval từ tin nhân viên — **Chờ chạy thử 003** |
| **005** | Kênh thứ hai (`Detect Human`) | Messenger / Zalo OA | Im 100% khi nhân viên gõ tay (`bot` ↔ `human`) — **Xong** |
| **006** | Gói nội bộ | Nhân viên | `audience: 'staff'` tra KPI — **Chờ chốt phạm vi** |
| **007** | Agent giám sát & vòng nâng cấp | Kỹ thuật | Tự bắt tín hiệu lỗi & mở issue GitHub — **Xong** |
| **008** | Cổng AI Studio (addon + queue) | Cả công ty | Chạy lô qua Chrome/AI Studio (`PR` tách repo) — **Xong T801–T811** |
| **009** | Agent tra cứu hải quan | Khách tra cứu | `32/42` công cụ Cổng OZ + `StateGraph` 7 nút — **Xong** |
| **014** | Lễ tân Đa Mặt Trận Hợp Nhất | 6 mặt trận & ERP | `omnichannel` + `/ban-le-tan` + `ai-live-v1/v2` — **Xong pha 0, chờ Đèn Đỏ** |
| **073** | Tiếp quản tìm khách Facebook | Nhà bán, doanh nghiệp nhập TQ | Bàn giao tri thức 12/12 ([specs/073](../specs/073-tiep-quan-tim-khach-facebook/spec.md)) — **Mở, chờ nhận** |

## Các đợt gần nhất đã gộp `main` (`Spec 062–072`)

| Spec | Nội dung chính | Bằng chứng & PR |
|---|---|---|
| **062** | Van hài hước theo cảm xúc (`witLevel`), phản xạ `< 5 ms`, song song công cụ miễn phí | `PR #378` (`91521ea`) |
| **063** | Luồng `POST /api/brain/ai-live-v2` (`NDJSON`), nén khẩu ngữ `<= 45` chữ | `PR #379` (`38d3a99`) |
| **064** | Động cơ 7 nút `OZ StateGraph` (`0-dep`), `ChatGraphAdapter` (cấm `Mastra`) | `PR #380` (`a48d591`) |
| **065** | Trí nhớ dài hạn `730+` ngày, khôi phục phiên `24h`, đồng bộ 2 chiều `oz-khach-api` | `PR #381` (`1262d65`) |
| **066** | Vá 2 P1 + 2 P2 + 2 P3 QA Ca 58 (`BVDLCN`, SĐT chưa xác thực, `RMB`, `MFN/VAT`) | `PR #383` (`cb68eb0`) |
| **067** | Vá 2 P2 + 2 P3 QA Ca 60 (`500RMB`, khóa `witLevel` SHTT, thoát `hs_lookup`) | `PR #384` (`d75f32e`) |
| **068** | Đồng bộ đầu nối cước `core/freight-neural-adapter.js` với `oz-freight-api` `2026-12-v2` | `PR #385` (`3cf9a45`) |
| **069** | Kit `#63` (`chatGraph`, `4->6` khe pháp lý, streamer) & Kit `#60` (lọc rác vi mô, DST) | `PR #386` (`3508ab5`) |
| **070** | Luồng NDJSON 4 pha `streamDeltas: true`, `turnId` `luot-[a-z]{10}`, `chuanHoaCauDoc` | `PR #387` (`de3367e`) |
| **071** | Phân ngưỡng cước Phương án B (`< 100 kg` bảng tĩnh, `>= 100 kg`/chính ngạch gọi `v2`) | `PR #388` (`7db4130`) |
| **072** | Tổng Vệ Sinh #4: cắt `ROADMAP.md <= 8 KB/80L`, lưu lịch sử, vá `:memory:`, `dead?=0` | Nhánh `072` |

## Ba quyết định chiến lược & thứ tự ưu tiên CEO

- **4 mặt trận & 1 cửa:** WebChat, Zalo Bot/OA, Nick Zalo & FB/Fanpage về chung `core/gate.js` (`T1201`–`T1208`).
- **Bàn trực:** Mở phân hệ Bàn Lễ Tân Đa Kênh trong `erp-xnk`, giữ song song báo phiếu nhóm Zalo nhân sự.
- **Ranh giới chốt đơn:** Gói cố định xuất `VietQR` (`moneyCheck: true`); lô XNK lớn tạo Đơn nháp cho người gọi chốt (luật 23/09).
- **Thứ tự ưu tiên:** `001 → 007 → 005`, `008` trước `003`, `003` trước `002`.

## Nguyên tắc "Không làm" & Chuẩn repo công khai

- **0-dependency:** Chỉ dùng Node `>= 22.13` thuần (`node:sqlite`), không cài NestJS hay LangChain.
- **Không tự gọi chốt đơn:** Khâu gọi điện chốt giá, chốt hợp đồng luôn do nhân sự thực hiện.
- **Không chăm sóc lại khi khách im:** Hiến pháp II — khách im lặng tuyệt đối không phát tin tự động.
- **Không phình máy trước nhu cầu:** Một tệp SQLite đáp ứng hàng nghìn tin/ngày.
- **Không lộ dữ liệu thật:** Tuyệt đối không đưa SĐT thật, token, khóa API hay IP nội bộ lên repo công khai.
- **Kỷ luật ghi chép nóng:** Giữ `docs/ROADMAP.md <= 80 dòng / 8 KB` và tổng tài liệu gốc `< 10.000` token.

## Liên kết tri thức & kiểm chứng

- **Lịch sử đầy đủ `Spec 001–071`:** [docs/lich-su/roadmap-2026.md](lich-su/roadmap-2026.md)
- **Kiến trúc & An toàn:** [docs/wiki/kien-truc.md](wiki/kien-truc.md) · [docs/wiki/an-toan.md](wiki/an-toan.md)
- **Tiến độ & Nhật ký sống:** [docs/wiki/tien-do.md](wiki/tien-do.md) · [docs/wiki/log.md](wiki/log.md)
- **Radar công nghệ & Sứ mệnh:** [docs/tech-radar.json](tech-radar.json) · [docs/su-menh-4-repo.md](su-menh-4-repo.md)
- **Cổng kiểm bắt buộc mỗi PR:** `npm test` · `npm run eval` · `node scripts/kiem-wiki.mjs --nghiem`
- **Kiểm toán độc lập:** `oz-pr-auditor` & `oz-repo-hygiene.mjs audit --repo zalo-bot`

---
*Cập nhật gọn ngày 2026-12-09 (Spec 072) — bản lưu trữ cũ nằm tại [docs/lich-su/roadmap-2026.md](lich-su/roadmap-2026.md).*
