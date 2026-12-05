# Lộ trình OZ Zalo Bot

Mỗi mục là một spec spec-kit riêng (`specs/NNN-ten/`). Spec sau chỉ bắt đầu khi spec trước đạt Success Criteria.
Thứ tự xếp theo: an toàn trước, rồi tới thứ ra tiền, rồi mới tới mở rộng.

| Spec | Tên | Cho ai | Ra tiền thế nào | Điều kiện bắt đầu |
|---|---|---|---|---|
| **001** | Nền tảng dùng chung | cả công ty | Không trực tiếp. Là điều kiện để bật lại bot cho khách (bot đang tắt từ 19/10/2026) | Đang làm · làm tiếp: **007**, rồi **005** |
| **002** | Tài khoản & điểm theo người dùng | khách tra cứu | Hiện mọi người dùng trừ điểm vào **một** `OZ_MCP_TOKEN` của công ty. 002: khách liên kết tài khoản Cổng OZ của mình (`xem_tai_khoan`), có hạn mức miễn phí/ngày, hết thì mời nạp điểm. Mỗi lượt tra cứu có tính phí là doanh thu, không còn là chi phí | 001 xong · làm **sau 003** |
| **003** | Gói CSKH bốn nấc | khách Fanpage/Zalo | Báo giá tạm tính + link sàn → hướng dẫn tự tìm hàng → gói dịch vụ tìm nguồn → khoá học 1-1. Mỗi nấc có điểm chuyển người đo được | 001 xong; eval ≥ 30 hội thoại thật; `moneyCheck: true` |
| **004** | Học từ người trả lời | đội CSKH | 1.451 tin nhân viên trả lời tay (7 ngày tới 04/11/2026) thành fixture eval + câu mẫu có nguồn; mỗi lần nhân viên sửa câu bot là một kịch bản mới | 003 chạy thử |
| **005** | Kênh thứ hai | khách Fanpage, Zalo OA | Messenger / Zalo OA theo `contracts/channel.md` với `detectsHumanReplies: true`: người gõ tay trên trang thì bot tự im | 001 xong |
| **006** | Gói nội bộ | nhân viên | Tra KPI, việc của mình, số liệu kế toán trên Google Sheet chung; `audience: 'staff'` | 001 xong; anh chốt phạm vi trợ lý kế toán |
| **007** | Agent giám sát & vòng nâng cấp | anh Thắng, đội dev | Script đo lỗi bằng code + Gemini miễn phí gom nhu cầu tuần → tự mở GitHub issue đúng repo (zalo-bot / ozplugin / hs-code-api), đo lại sau khi sửa. Mỗi lỗi bắt sớm là một lần không mất khách | 001 xong · làm **trước 005** |
| **008** | Cổng AI Studio (addon Chrome + hàng đợi dùng chung) | cả công ty | Chạy Gemini qua giao diện AI Studio thay vì API: soạn nháp CSKH và việc lô gần như 0 đồng; quá hạn thì tự chuyển API. Dùng chung cho hs-code-api, 007, SEO | 001 xong · phải có **trước 003** · sẽ tách repo `ozvietnam/studio-gateway` |
| **009** | Agent tra cứu hải quan (vòng lặp gọi công cụ Cổng + nhớ 4–6 lượt) | khách tra cứu | Bot hiểu câu hỏi gộp và câu hỏi nối tiếp, trả lời đúng ý thay vì đổ dữ liệu; dùng được cả 25 công cụ Cổng thay vì 7 gói cố định. Công cụ tính điểm chỉ chạy khi khách đồng ý | 001 xong lịch sử hội thoại (T033, T037), jobs (T021), eval (T030); chờ Clarify mô hình + ngưỡng chi phí |
| **010** | Giao việc cho thợ ngoài (Antigravity, Muse Code) từ Claude Code | đội dev | Không trực tiếp. Gói Anthropic Ultra đang hết hạn mức giữa phiên; thuê thợ ngoài (Google AI Ultra ~100 USD/tháng, hoặc Muse Code của Meta từ 5 USD/tháng) làm việc khối lượng lớn, Claude Code giao việc rồi chấm bài | **Đóng — đã hiện thực ở tầng văn phòng (ADR-0022)** · bể thợ Google AI Ultra + trạm kiểm soát dữ liệu của văn phòng; đóng spec 010 trong repo, Muse Code gác lại |
| **012** | Lễ tân đa mặt trận (4 mặt trận · Bàn Lễ Tân `erp-xnk` · VietQR vs Đơn nháp) | khách 4 mặt trận & CSKH | Gói cố định / khóa học / nạp điểm tra cứu xuất thẻ xác nhận + mã `VietQR` thu tự động (`moneyCheck: true`); lô XNK ủy thác & vận chuyển lớn tạo **Đơn nháp trên `erp-xnk`** để nhân sự gọi chốt (luật 23/09) | **Xong 10 module (`T1201`–`T1210`)** + Livesite chạy thật |
| **013** | Nâng Não & Hệ Thần Kinh Bé Quyên (28 công cụ · `FTS5` · `ai-live-v1` · `oz-freight-api`) | khách 4 mặt trận & khán giả `ai-live` | Giải quyết câu gộp đa ý `0` điểm trên Cổng OZ, nhớ mạch 3 tầng liên gói (`HS ↔ Cước ↔ ERP`), tra nhanh `12` thẻ tri thức `FTS5`, và cấp não thống nhất cho `ai-live` (`POST /api/brain/ai-live-v1`) | **Đã gộp `main` (`PR #316`, `T1301`–`T1305`)** |
| **014** | Triển Khai Đa Mặt Trận & Bàn Lễ Tân Hợp Nhất (`multi-channel` · `/ban-le-tan` · Nick CN · `omnichannel`) | 6 mặt trận & Bàn Lễ Tân `erp-xnk` | Gom trọn WebChat, Zalo Bot/OA, Fanpage Messenger, Nick chính chủ về 1 cửa gửi `core/gate.js` + giao diện Bàn Lễ Tân `/ban-le-tan` & cầu nối `ai-live-v1` | **Xong `T1401`–`T1405` (Pha 0 + Đèn Xanh/Vàng)**; chờ **4 Chốt Đèn Đỏ** CEO/QT |
| **015** | Chuẩn hóa Luồng Lễ tân — Hải quan & Cổng Nghiệm thu Thực địa | khách tra HS & toàn bộ mặt trận lễ tân | Khóa ranh giới `CAN_DU_KIEN` không rò mã ứng viên hay gọi thuế/thủ tục sai, lọc câu hỏi Cổng thông minh, hỗ trợ `"chi tiết"` giữ căn cứ, thêm Cổng nghiệm thu thực địa chạy Cổng thật | **Xong `T1501`–`T1505`** + nghiệm thu thực địa đạt `5/5` |
| **016** | Vá trọn gói 5 Phiếu Lỗi QA & Bảo mật Mũ Trắng (`oz-kiem-dinh` Đợt 1) | khách web, Zalo & toàn bộ hạ tầng lễ tân | Đóng lỗ hổng lộ `/demo-api/*`, IDOR/SSE `/api/webchat/*`, SSRF `photoUrl`, `/metrics` công khai, hở PII/LLM & bổ sung giao diện WebChat sạch tại `/` | **Xong `T1601`–`T1605`** + kiểm thử bảo mật & thực địa `5/5` |
| **017** | Vá toàn diện Vòng 2 (`ZALO-R2-01..08` — Pháp lý XNK, PII, SSRF, Identity & UX WebChat) | khách web, Zalo & hệ thống đa mặt trận | Nâng kho tri thức lên `17` thẻ + định tuyến thẳng `hs_agent` & chặn SHTT không tạo Lead; bảo toàn hotline OZ (`allowPhones`), khóa SĐT WebChat chưa xác thực không cướp tài khoản Zalo (`profile: null` bản production), chặn SSRF IPv6/NAT64/6to4/TOCTOU DNS, mở rộng `redact`/`findLeak` PII & rào prompt injection, nâng cấp UX widget/desktop/mobile và đồng nhất `loadSharedConfig` | **Xong `T1701`–`T1705`** (`017-va-toan-dien-vong-2`) |
| **018** | Siết bảo mật & định tuyến XNK Vòng 3 (`ZALO-R3-01..07`) | khách web, Zalo, `ai-live-v1` & hệ thống đa mặt trận | Khóa kín SSRF `media-minio`/`flow-photo`/`vision`/`.sslip.io` (`agent:false`, deadline); siết `RE_SHTT_COUNTERFEIT` & ưu tiên pháp lý (`VNACCS`, `gia công miễn thuế`) về `hs_agent`; vá triệt để bypass PII URL/CCCD/CMND/MST/STK/`/Users/`/tên 1 âm tiết; lọc `<` `>` mọi trường prompt + chống `askGemini`/`aiLiveBridge` bịa số & untrusted history; giữ `DEFAULT_COMPANY_PHONES` + chuẩn hóa hotline `0084`/`840`/`+84 (0)`/`(1)`; mặc định `requireVisitorToken = true` + khóa `DEMO_PANEL` prod | **Xong `T1801`–`T1804`** (`018-siet-bao-mat-va-xnk-vong-3`) |
| **019** | Vá toàn diện Vòng 4 → Vòng 5 (`ZALO-R4-01..06`) | khách web, Zalo & hệ thống đa mặt trận | Khớp `localMediaDir` cho URL đầy đủ từ `saveInlinePhoto`; vá 4 đường né SHTT (`không chính hãng`, `replica`/`rep`, `tránh mua nhầm` kèm xưởng, >40 ký tự/`Lacoste`); vá CMND JSON, STK `NH`/`chuyển khoản`, MST >6 từ, `;secret=` & siết `isEcomCccdSegment`; bỏ `raw` khỏi `evidence`, lọc `!m.untrusted` ở `offlineFallback`, chặn HS gạch nối & `EUR`/`CNY`/`NDT`; ổn định câu XNK không dấu + lọc nhiễu `49070060`; siết `mediaMatch`, `capVoiceDay` & hotline động | **Xong `T1901`–`T1904`** (`019-va-toan-dien-vong-5`) |
| **020** | Ổn định dứt điểm `ZALO-R4-05` & lọc fallback sạch | khách web, Zalo & hệ thống đa mặt trận | Ưu tiên mô hình dự phòng `gemini-3.5-flash` trước `gemini-flash-lite-latest`; cảnh báo `tim_ma_hs` không dấu & giới hạn tối đa 2 lần tìm mỗi lượt + tổng hợp vòng cuối không kèm công cụ; nâng ngưỡng `pickTimRow` (`score >= 2`, bỏ `- Loại khác`) & cắt ghi chú `buildSafeFallbackFromTraces` đúng ranh giới câu | **Xong `T2001`–`T2004`** (`020-on-dinh-agent-vong-5`) |
| **021** | Vá toàn diện Vòng 5 → Vòng 6 (`ZALO-R5-01..06`) | khách web, Zalo & hệ thống đa mặt trận | Vá SHTT `rep 1-1`/gap dài/bỏ chặn oan cước & luật SHTT/sửa `vat 8%`; bắt `passport`, `stk`/`mst` JSON & `()`, `CK 12345678`, `%3Bsecret=`/`;refresh_token=` & CCCD `.jpg`; siết HS đa định dạng/10 số/`85076000 W`, ngoại tệ tiền tố, `nghìn`/`tỷ`/`500 đồng` & `pctSrc`; nối `HOTLINE` vào `createCskhPack` + chuẩn `(1)` & `+84 (0)`; nâng `19` thẻ tri thức (`XNK-04`, `XNK-10`, `XNK-23`) + `{ thought: true }` failover; siết `matchLocalMedia` port/scheme, `u.origin` & `isSafeMediaCand` chống traversal | **Xong `T2101`–`T2105`** (`021-va-toan-dien-vong-6`) |

## Ba quyết định chiến lược CEO (03/12/2026 — Spec 012)

- **(A) Tổng đài Lễ tân 4 mặt trận & 3 giai đoạn:** `zalo-bot` phục vụ 4 mặt trận đầu ra gồm **(1) Website Chatbot**, **(2) Zalo Bot & Zalo OA**, **(3) Nick Zalo chính chủ phân công riêng**, **(4) Nick Facebook chính chủ & Fanpage Messenger**, triển khai qua 3 giai đoạn `T1201`–`T1208` (`T1201` Debounce 3–5s, `T1202` WebChat Adapter, `T1203` Khâu nối hồ sơ đa kênh theo SĐT & ký ức Tầng 2, `T1204` Gói CSKH 4 nấc nối cước `oz-freight-api` + `content-factory`, `T1205` Lưu ảnh bền vào MinIO nội bộ + phân loại 4 loại ảnh, `T1206` Bảng `channel_accounts` mã hóa AES-256 + nhân xưng + loại trừ, `T1207` Dịch vụ cầu nối tách rời Nick Zalo/FB chính chủ có trễ gõ 3–8s & chủ nick gõ tay là im 100%, `T1208` API phân hệ "Bàn Lễ Tân Đa Kênh" trong `erp-xnk`).
- **(B) Bàn trực nhân viên:** Mở phân hệ **"Bàn Lễ Tân Đa Kênh" ngay bên trong `erp-xnk`**, giữ song song báo phiếu nhóm Zalo nhân viên (`STAFF_CHAT_ID`).
- **(C) Ranh giới chốt đơn & thu tiền:** Gói cố định / khóa học / nạp điểm tra cứu dùng thẻ xác nhận + `VietQR` thu tự động (`moneyCheck: true`); lô hàng XNK ủy thác / vận chuyển lớn tạo **Đơn nháp trên `erp-xnk`** để kinh doanh gọi chốt.

## Thứ tự anh Thắng chốt (04/11 và 06/11/2026)

**001 → 007 → 005**, **008 trước 003** (cập nhật 04/11 18:05), và **003 trước 002** (cập nhật 06/11): có agent giám sát trước khi mở sang Fanpage. 005: anh chọn đưa lõi sang kênh Fanpage / Zalo OA. Ở đó khách thật đang nhắn nhiều nhất
(1.451 tin nhân viên trả lời tay trong 7 ngày), và kênh Messenger cho phép bot tự im khi thấy người gõ tay trên trang.
Các spec 004, 006 chưa xếp thứ tự; xếp lại khi 005 xong.

Lưu ý khi tới 003 (CSKH): đây là gói rủi ro nhất, vì 18 sự cố trong `specs/001-nen-tang-chung/research.md` đều ở mảng này.
003 cần eval của 004 chạy song song.

## Không làm (và lý do)

- **Không viết lại bằng framework** (NestJS, LangChain…): repo không có dependency và chạy ổn. Thêm framework là thêm thứ phải vận hành mà không chặn được sự cố nào trong research.
- **Không để bot gọi điện, tự chốt đơn, tự đặt giá**: kinh nghiệm 23/09: khâu "gọi chốt" là việc của người. Máy dọn đường (xếp thứ tự, soạn câu mở đầu, nhắc giờ).
- **Không thêm luồng quét định kỳ để "chăm sóc lại"** khách im lặng: Hiến pháp II. Tự về `bot` sau khoảng lặng không phải "chăm sóc lại": nó chỉ đổi trạng thái phòng, không gửi tin nào.
- **Không nhiều tiến trình / nhiều máy** trước khi lưu lượng cần. SQLite một tệp đủ cho vài nghìn tin/ngày.

## Về "lên trending GitHub"

Repo hiện là **công khai** (public), tuân theo đầy đủ các quy tắc an toàn dữ liệu và bảo mật (không lộ bí mật, số điện thoại thật, thông tin nội bộ). Muốn có cộng đồng và lên trending thì cần hoàn thiện **phần lõi** (`core/`, `channels/`, `eval/`,
khung gói mẫu): "khung bot Zalo an toàn cho doanh nghiệp, có cửa gửi, người cầm phòng, eval".
Các tri thức nghiệp vụ sâu và khoá Cổng OZ nội bộ vẫn được bảo vệ hoặc tách riêng. Việc mở rộng cộng đồng chỉ nên làm sau khi 001 đạt SC-001…SC-007:
số đo thật là thứ thuyết phục người ngoài, README đẹp thì không.
