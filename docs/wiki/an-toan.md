# An toàn

> Cập nhật: 2026-12-07 · commit: 38d3a99
> Cập nhật: 2026-12-07 · commit: 91521ea
> Cập nhật: 2026-12-07 · commit: 686e37e
> Cập nhật: 2026-12-07 · commit: f8ed240
> Cập nhật: 2026-12-07 · commit: 2251c7a
> Cập nhật: 2026-12-07 · commit: 2207ae6
> Cập nhật: 2026-12-06 · commit: 2d4f308
> Cập nhật: 2026-12-06 · commit: 8536b84
> Cập nhật: 2026-12-06 · commit: 98d8dd1
> Cập nhật: 2026-12-06 · commit: 91dc1a6
> Cập nhật: 2026-12-06 · commit: aa575d9
> Cập nhật: 2026-12-06 · commit: 1b1ede9
> Cập nhật: 2026-12-06 · commit: f6c7c25
> Cập nhật: 2026-12-06 · commit: d1b65f8
> Cập nhật: 2026-12-06 · commit: 0ce5417
> Cập nhật: 2026-12-06 · commit: 7eb08a8
> Cập nhật: 2026-12-06 · commit: 554bb81
> Cập nhật: 2026-12-06 · commit: a28298c
> Cập nhật: 2026-12-06 · commit: 942762b
> Cập nhật: 2026-12-06 · commit: 6297e73
> Cập nhật: 2026-12-06 · commit: 2544787
> Cập nhật: 2026-12-06 · commit: 650f5e5
> Cập nhật: 2026-12-06 · commit: b95daf4
> Cập nhật: 2026-12-06 · commit: f62bada
> Cập nhật: 2026-12-06 · commit: 15ef0aa
> Cập nhật: 2026-12-06 · commit: 91de584
> Cập nhật: 2026-12-06 · commit: 9be4db1
> Cập nhật: 2026-12-06 · commit: d3e4155
> Cập nhật: 2026-12-06 · commit: 1fd103a
> Cập nhật: 2026-12-06 · commit: b51bed2
> Cập nhật: 2026-12-06 · commit: c40a2b2
> Cập nhật: 2026-12-05 · commit: c40a2b2
> Cập nhật: 2026-12-05 · commit: cba82d7
> Cập nhật: 2026-12-05 · commit: a7f96fd
> Cập nhật: 2026-12-05 · commit: 79279bf
> Cập nhật: 2026-12-05 · commit: b56ea5c
> Cập nhật: 2026-12-05 · commit: 65beb7f
> Cập nhật: 2026-12-05 · commit: 85d0d89
> Cập nhật: 2026-12-05 · commit: 8b9d62b
> Cập nhật: 2026-12-04 · commit: b784aae
> Cập nhật: 2026-11-25 · commit: bd349e6

Trang này đối chiếu 9 điều hiến pháp với code thật trên nhánh `main`. Mỗi điều có hai phần rõ ràng: **đã có code ở đâu** và **điểm cần lưu ý / kiểm chứng**.

Hệ thống tuân thủ kiến trúc **một đường xử lý duy nhất**: `server.js:85` nối thẳng vào lõi `core/engine.js:38`, mọi tin ra ngoài đều qua đúng một cửa gửi `core/gate.js:117` và được bảo vệ bởi nhiều lớp kiểm duyệt độc lập.

## Đọc trước: một đường, một cửa gửi

| Điểm vào | Cách gửi tin | Trạng thái |
|---|---|---|
| `server.js:85` (dựng engine) | qua cửa gửi `core/gate.js:117` | đang chạy thật |

Nơi duy nhất trong toàn bộ mã nguồn sản xuất gọi `channel.sendText` là `core/gate.js:88`. Nguyên tắc này được bảo chứng bằng bài kiểm thử hồi quy quét đệ quy toàn bộ repo tại `test/core/one-gate.test.mjs:200`.

## Bảng tổng quan 9 điều

| Điều | Tên | Trạng thái |
|---|---|---|
| I | Một cửa gửi | Đạt (`core/gate.js:117`, `core/gate-decide.js:81`, `test/core/one-gate.test.mjs:200`) |
| II | Người trước máy | Đạt (`core/handoff.js:100`, `core/engine.js:177`, `core/gate-decide.js:101`, `core/intents.js:120`) |
| III | Số tiền do code tra | Cửa sẵn sàng (`core/gate-decide.js:175`, `core/sanitizer.js:223`, `packs/hs/editor.js:23`; gói hs đặt `moneyCheck: false` ở `packs/hs/index.js:26`) |
| IV | Bằng chứng thắng lời khai | Đạt (`core/store/schema.js:35`, `core/gate.js:59`, `core/engine.js:155`, `scripts/audit.mjs:1`) |
| V | Tri thức một nhà | Đạt (`packs/hs/packages.js:190`, `core/mcp.js:156`, `core/registry.js:9`) |
| VI | Đơn giản, không phụ thuộc | Đạt phần lớn (`package.json:8` Node ≥ 22.13, 0 dependency; 1 tệp `core/` vượt 300 dòng (`core/engine.js`); 3 tệp `packs/hs/` vượt 300 dòng) |
| VII | Sai thì dừng | Đạt (`core/gate-decide.js:94`, `core/gate.js:220`, `core/handoff-ticket.js:107`, `server.js:74`, `server.js:87`) |
| VIII | Trung thực với khách | Đạt (`core/intents.js:185`, `core/intents.js:218`, `packs/hs/packages.js:365`, `packs/hs/input.js:686`) |
| IX | Bí mật không bao giờ lộ | Đạt (`core/redact.js:159`, `core/sdt.js:231`, `core/sanitizer.js:115`, `core/webchat-security.js:35`, `scripts/audit.mjs:29`, `core/gate-decide.js:170`) |

---

## Điều I — Một cửa gửi

**Yêu cầu.** Mọi tin đi ra khách đều qua đúng một hàm `gate.send()`; cửa chỉ được gửi, bỏ, hoãn hoặc từ chối, không bao giờ sửa chữ trong câu (`.specify/memory/constitution.md:10`). Code gửi đi mà không qua cửa là lỗi chặn merge (`.specify/memory/constitution.md:13`).

**Đã có code.**

- Quyết định là hàm thuần, không I/O: `core/gate-decide.js:81`.
- Thi hành quyết định và ghi vào outbox: `core/gate.js:117`.
- Nơi duy nhất gọi `channel.sendText`: `core/gate.js:88`.
- Cửa không sửa câu: chỉ tách tin dài bằng `splitText` ở `core/gate.js:76`, tin gốc lưu nguyên văn ở `core/gate.js:158`.
- Bốn loại quyết định:
  - **gửi**: `core/gate-decide.js:181`.
  - **bỏ**: trùng idempotent (`core/gate-decide.js:97`, `core/gate.js:140`) và trùng nội dung theo Jaccard (`core/gate-decide.js:164`).
  - **hoãn**: giờ yên hoặc vượt trần gửi (`core/gate-decide.js:110`, `core/gate-decide.js:117-119`).
  - **từ chối**: tin rỗng (`core/gate-decide.js:94`), phòng do người / bị chặn (`core/gate-decide.js:101`), gửi chủ động không có nợ (`core/gate-decide.js:109`), rò rỉ dữ liệu (`core/gate-decide.js:170`), số tiền thiếu bằng chứng (`core/gate-decide.js:178`).
- Gói nghiệp vụ không tự gửi tin: chỉ trả về câu trả lời (`specs/001-nen-tang-chung/contracts/pack.md:23`), lõi đưa từng câu qua `reply` gọi `gate.send` tại `core/engine.js:239`.
- Test khoá một cửa gửi trên toàn repo: `test/core/one-gate.test.mjs:200`.

**Điểm cần lưu ý.**
Không có ngoại lệ. Mọi tin nội bộ, tin báo lỗi, phiếu nhân viên, bản tin gộp đều phải đi qua `core/gate.js`.

---

## Điều II — Người trước máy

**Yêu cầu.** Phòng chat ở trạng thái `human` thì bot im hoàn toàn; phòng trở về `bot` khi nhân viên ra lệnh rõ ràng, hoặc tự trở về sau khoảng lặng lâu (mặc định khoảng 2 giờ), và tự trở về chỉ đổi trạng thái phòng, không gửi tin (`.specify/memory/constitution.md:16`, `.specify/memory/constitution.md:17`). Trong nhóm, trạng thái tính theo từng người (`convId`), không chặn cả nhóm.

**Đã có code.**

- Cửa từ chối gửi tin khi cuộc trò chuyện do người hoặc bị chặn: `core/gate-decide.js:101`.
- Trạng thái hiệu dụng đọc qua `effectiveState` (`core/gate.js:22`): `chats.state = 'blocked'` chặn cả nhóm, `convs.state` (`human`/`blocked`) chặn theo từng người (`convId`).
- Máy trạng thái phòng quản lý theo người tại `core/handoff.js:100` (`stateOf`), `core/handoff.js:137` (`toHuman`), `core/handoff.js:139` (`toBot`), `core/handoff.js:141` (`block`), `core/handoff.js:147` (`touch`).
- Cơ chế tự trở về bot sau khoảng lặng: `HUMAN_IDLE_MS = 7_200_000` (2 giờ) tại `core/handoff.js:32`. Bộ đếm tính từ tin cuối của người, không tính tin bot.
- Lõi nhường phòng cho người: `core/engine.js:155` (`ghiVao`) và `core/engine.js:177` chuyển nhánh xử lý sang `human.im` (`core/engine-handoff.js:54`): bot im hoàn toàn (0 tin ra), ghi nhận tin vào bảng `messages` và chuyển tiếp nội dung tin nhắn khách vào phiếu hỗ trợ qua `chuyen` (`core/engine-handoff.js:67`).
- Nhận diện ý định gặp người: `core/intents.js:120` (`wantsHuman`), lõi chuyển phòng và mở phiếu tại `core/engine-handoff.js:67`.
- Lệnh nhân viên điều khiển phòng: `core/handoff.js:177` (`/tl`, `/nhan`, `/tra-bot`, `/chan`, `/chan-nhom`, `/cho`).
- Test kiểm chứng: `test/core/handoff-state.test.mjs`, `test/core/engine-handoff.test.mjs`, kịch bản eval `eval/fixtures/human-room.jsonl`.

**Điểm cần lưu ý.**
Phòng `human` chỉ được trả về `bot` khi nhân viên gõ `/tra-bot` hoặc sau 2 giờ không có tin nhắn mới từ người.

---

## Điều III — Số tiền do code tra

**Yêu cầu.** Thuế, cước, giá, phí chỉ lấy từ kết quả công cụ hoặc bảng dữ liệu; mô hình được diễn đạt, không được tự ra số (`.specify/memory/constitution.md:22`). Gói có cờ `moneyCheck` thì cửa từ chối tin có con số tiền không xuất hiện trong bằng chứng của lượt (`.specify/memory/constitution.md:23`).

**Đã có code.**

- Cửa kiểm cờ `moneyCheck`: `core/gate-decide.js:175`.
- Gom tập số đã có trong bằng chứng: `core/gate-decide.js:56` (`evidenceNumbers`).
- Từ chối khi có số không có căn cứ trong bằng chứng: `core/gate-decide.js:178`.
- Bộ trích xuất số tiền trong văn bản: `core/text.js:55` (`extractMoney`).
- Não biên tập kiểm từng con số của bản chốt viết lại so với bản gốc: `packs/hs/editor.js:23` (`soDungChuan`) và `packs/hs/editor.js:48`. Lệch số thì huỷ bản chốt, giữ bản đầy đủ.
- Mô-đun kiểm số theo giá trị: `core/sanitizer.js:223` (`kiemSoTheoGiaTri`), chuẩn hoá giá trị số tại `core/sanitizer.js:169` (`chuanHoaGiaTriSo`); chống bịa mã nước xuất xứ làm sai dòng thuế ưu đãi FTA/MFN qua một cửa quyết định `xuatXuCua` (`packs/hs/input.js:686`, xem tiểu mục dưới Điều VIII).

**Điểm cần lưu ý.**
Gói hải quan hiện đặt `moneyCheck: false` tại `packs/hs/index.js:26` vì dữ liệu thuế trả về từ Cổng OZ dạng văn bản phong phú chưa có schema số cố định. Tuy nhiên, toàn bộ hạ tầng kiểm duyệt ở cửa và não biên tập (`packs/hs/editor.js`) đã sẵn sàng kích hoạt.

---

## Điều IV — Bằng chứng thắng lời khai

**Yêu cầu.** Mỗi lượt ghi một bản ghi audit: tin vào, gói được chọn, công cụ đã gọi kèm kết quả, quyết định của cửa, tin ra (`.specify/memory/constitution.md:27`). Câu "đã gửi, đã xong" phải trỏ được tới bản ghi (`.specify/memory/constitution.md:28`).

**Đã có code.**

- Bảng audit: `core/store/schema.js:35`, chỉ mục theo lượt tại `core/store/schema.js:55`.
- Ghi tin vào: `core/engine.js:155` (`ghiVao`).
- Ghi gói được chọn: `core/engine.js:224`, `core/engine.js:249`.
- Ghi tin ra cùng quyết định của cửa: `core/gate.js:59` (`auditGate`), lưu `turn_id`, `chat_id`, `conv_id`, `idemKey`, `decision`, `reason`.
- Ghi kết quả công cụ Cổng OZ: `core/engine-ctx.js:30`.
- Lịch sử tin khách: `core/engine.js:205`. Lịch sử tin bot/nhân viên: `core/gate.js:108`.
- CLI tra cứu audit: `scripts/audit.mjs:1` mở SQLite ở chế độ chỉ đọc `scripts/audit.mjs:176`, định dạng giờ VN `scripts/audit.mjs:158`, che dữ liệu nhạy cảm theo Điều IX (`scripts/audit.mjs:29`). Chạy bằng lệnh `npm run audit` (`package.json:15`).
- Kiểm tra tính toàn vẹn `messages`: hàm `checkMessages` trong `eval/run.mjs:261` đối chiếu số tin khách vào, tin gửi ra và số dòng `messages` trên toàn bộ các kịch bản eval.

**Điểm cần lưu ý.**
Mọi tin nhắn thành công trên hệ thống đều có thể truy vết ngược về mã lượt `turn_id` tương ứng qua `npm run audit -- --turn <id>`.

---

## Điều V — Tri thức một nhà

**Yêu cầu.** Tri thức nghiệp vụ nằm ở Cổng OZ (MCP) hoặc tệp dữ liệu có chủ; không nhúng tri thức vào code hay prompt (`.specify/memory/constitution.md:32`, `.specify/memory/constitution.md:33`).

**Đã có code.**

- Danh mục gói khai báo tên công cụ của Cổng, không chứa bảng mã hay bảng thuế: `packs/hs/packages.js:190` (`:194`, `:484`).
- Bot tự đọc danh sách công cụ của Cổng OZ: `core/mcp.js:156` (cache 10 phút tại `core/mcp.js:51`, tôn trọng `ttlms: 0`), gọi công cụ ở `core/mcp.js:175`.
- Lõi nạp gói theo thư mục, gói tự khai công cụ cần: `core/registry.js:9`.
- Não AI chỉ định tuyến và chép dữ kiện: `packs/hs/brain.js:96`.

**Điểm cần lưu ý.**
Repo hoàn toàn không lưu trữ tệp dữ liệu biểu thuế hay mã HS cứng, toàn bộ truy vấn được uỷ thác sang Cổng OZ.

---

## Điều VI — Đơn giản, không phụ thuộc

**Yêu cầu.** Node từ 22.13 trở lên, chỉ dùng thư viện chuẩn, không thêm package runtime; mỗi tệp một trách nhiệm, dưới 300 dòng (`.specify/memory/constitution.md:36`, `.specify/memory/constitution.md:37`).

**Đã có code.**

- Khai báo phiên bản Node: `package.json:8` (`>=22.13`).
- Không có `dependencies` trong `package.json`: toàn bộ hệ thống sử dụng thư viện chuẩn của Node.js (bao gồm `node:sqlite` mở ở `core/store.js:9`).
- Giới hạn độ dài tệp: các tệp trong `core/` phần lớn dưới 300 dòng (ví dụ `core/gate.js`: 232 dòng, `core/handoff.js`: 297 dòng, `core/sanitizer.js`: 252 dòng, `core/sdt.js`: 240 dòng, `core/attribution-store.js`: 173 dòng, `core/triage-router.js`: 231 dòng, `core/khach-api-adapter.js`: 267 dòng, `core/identity-stitch.js`: 244 dòng, `core/erp-reception.js`: 251 dòng, `core/webchat-gateway.js`: 280 dòng, `core/webchat-security.js`: 172 dòng, `core/long-term-memory.js`: 253 dòng, `core/memory-summary.js`: 150 dòng, `core/personal-bridge-gateway.js`: 167 dòng, `core/hermes-cskh-playbook.js`: 115 dòng, `core/quyen-soul.js`: 139 dòng, `core/quyen-persona.js`: 126 dòng, `core/human-detector.js`: 86 dòng); ngoại lệ đang mở được ghi ở mục "Điểm cần lưu ý" bên dưới.
- CLI tra cứu audit cũng dưới 300 dòng: `scripts/audit.mjs` (249 dòng).
- CI chạy test và eval trên Node 22: `.github/workflows/ci.yml:17` và `.github/workflows/ci.yml:18`.

**Điểm cần lưu ý.**
Hiện tại có bốn tệp vượt quá 300 dòng: `packs/hs/packages.js` (729 dòng), `packs/hs/render.js` (614 dòng), `core/engine.js` (341 dòng) và `packs/hs/input.js` (713 dòng) — đo bằng `wc -l` ngày 2026-12-06 (giờ VN) trên nhánh `main` (`packs/hs/render.js` xuất `laChuaDongY` tại `:152`, `cleanSafe` tại `:176`, `cleanHsDigits` tại `:183` kèm chặn raw control char `[\u0000-\u001F\u007F]`, kiểm `duLieu(phanLoai)` & bọc `cleanSafe` (`stripAngleAndCtrl` + `isSafeText` gồm `hasInternalTerms` + `redact`/`cheSdt`) xuyên suốt `scalar` `:67`, `itemLine` `:86`, `renderGeneric` `:116`, `businessText` `:168`, `dongThueSuat` `:239`, `renderTax` `:260`, `phanTichChinhSach` `:295`, `renderPolicy` `:370`, `renderPhanLoaiDayDu` `:401`, `renderSearch` `:478`, `renderResult` `:503`, `renderClassify` `:529` để `packs/hs/render-shtt.js` (250 dòng `< 300`) ở `:19,20,55,132,135,140,143,148,170,172,221-242` cùng mọi form hiển thị chặn mã lỗi `CHUA_DONG_Y` qua quét đệ quy sâu `<= 12` tầng mọi chuỗi/mảng/object và khóa injection/SĐT, giữ ranh giới `CAN_DU_KIEN`, `locCauHoiCong` và `cheSdt` từ `core/sdt.js:231`; `core/quyen-tool-policy.js` giữ 229 dòng, `core/text.js` 109 dòng, `core/receptionist-brain.js` 258 dòng, `core/quyen-agent-loop.js` 246 dòng, `core/quyen-wit.js` 145 dòng, `core/quyen-parallel-tools.js` 97 dòng, `core/ai-live-v2-helper.js` 190 dòng, `core/ai-live-bridge.js` 212 dòng, `core/live-lifecycle-kit.js` 220 dòng, `services/webchat-demo/neural-wiring.js` 199 dòng, `core/oz-state-graph.js` 194 dòng, `core/chat-graph-adapter.js` 28 dòng, `core/brain-xnk-guard.js` 134 dòng, `core/oz-cortex-adapter.js` 160 dòng, `packs/cskh/router.js` 218 dòng, `core/redact.js` 195 dòng, `core/sdt.js` 240 dòng, `core/customers.js` 264 dòng).

`packs/hs/dien-cho-thieu.js` hai lần chạm trần rồi được cắt theo đúng ranh trách nhiệm, nên không thành tệp vượt mốc thứ tư:

- vòng soát 2 (chạm 320 dòng): hai hàm ĐO thuần (`coThongSo`, `nhanDienCuTraDi`) chuyển sang `packs/hs/ky-luat-hoi.js` cho đúng phân công "tệp này DỰNG câu hỏi, tệp kia ĐO";
- vòng soát 3 (chạm 332 dòng sau bản vá hai điểm người soát chặn): hàm ĐỌC câu khách trả lời (`xuLyTraLoiHoiLai`) chuyển sang tệp mới `packs/hs/doc-tra-loi.js`.

Vòng soát 5 của PR 213 cắt tiếp theo cùng ranh đó, vì bản vá hai điểm người soát chặn (khách sửa tên lần thứ hai; khách HỎI LẠI thì câu hỏi bị gửi đi làm tên hàng) đẩy `packs/hs/ky-luat-hoi.js` lên 367 dòng:

- nhận diện câu khách HỎI LẠI (`laCauHoiKhach`, `bocCumHoi`, `laHoiThuocTinh`) sang tệp mới `packs/hs/cau-hoi-khach.js` (lúc tách chỉ 120 dòng, số đo hiện nay ghi ở đoạn dưới);
- các hàm ĐỌC câu trả lời (`docTraLoiTen`, `bocXaGiao`, `laXacNhan`, `bocDemDau`) và các mẫu chữ của chúng về `packs/hs/doc-tra-loi.js` — chúng là phần ĐỌC, không phải phần ĐO.

Nay cả năm tệp của lớp hỏi lại đều dưới trần: `packs/hs/dien-cho-thieu.js` (197 dòng), `packs/hs/nhanh-hoi-hang.js` (229 dòng), `packs/hs/doc-tra-loi.js` (238 dòng), `packs/hs/ky-luat-hoi.js` (299 dòng), `packs/hs/cau-hoi-khach.js` (154 dòng) — đo bằng `wc -l` ngày 2026-11-25 sau OZV-2305 (lát 10 OZV-437: `CUM_HOI` nhận thêm "làm chi" — neo cuối câu như câu hỏi ngược, vì bản `norm()` bỏ dấu làm "chi tiết" thành hai từ nên tên hàng "máy làm chi tiết gỗ" sẽ khớp oan nếu không neo — và "tác dụng gì" viết đủ cụm kèm "gì") sau OZV-2266 (lát 3 OZV-437: `LENH_DAU_RE` nhận thêm "tra (cứu) mã hs", "xin/check mã hs", "tra hscode" và có biên cuối từ sau `hs` để không ăn nửa chữ; `packs/hs/dien-cho-thieu.js` bỏ bản chép tay regex, nhập `LENH_DAU_RE` từ `packs/hs/ky-luat-hoi.js` — một bộ đo duy nhất — sau OZV-2263 (lát 2c: `CUM_HOI` thêm "ở đâu/chỗ nào/bao nhiêu/làm gì-làm sao" và câu hỏi ngược "(phải|đúng) (không|chưa)" neo cuối câu; `bocCumHoi` đo lại bằng `thongSoTrong` thay replace cụm hỏi) và sau OZV-2245 đã tách `chatLieuNgoaiTen` cho `soChiTiet` và dọn gọn công dụng ở `packs/hs/ky-luat-hoi.js`, `packs/hs/dien-cho-thieu.js` và `packs/hs/nhanh-hoi-hang.js`). Các hàm đã chuyển vẫn được tệp cũ XUẤT LẠI để `packs/hs/packages.js`, `packs/hs/loc-tap-am.js` và các test cũ không phải đổi đường dẫn nhập.

---

## Điều VII — Sai thì dừng

**Yêu cầu.** Không chắc trạng thái thì không gửi, và báo nhân viên; mọi bước gửi đều idempotent nên khởi động lại không bao giờ gây gửi trùng (`.specify/memory/constitution.md:41`, `.specify/memory/constitution.md:42`).

**Đã có code.**

- Cửa dừng thay vì gửi: từ chối khi tin rỗng `core/gate-decide.js:94`, từ chối khi không có nợ `core/gate-decide.js:109`, bỏ khi trùng nội dung `core/gate-decide.js:164`.
- Báo nhân viên và tạo phiếu: `core/gate.js:66` gọi `onTicket` hoặc `onAlert`, nối vào `handoff.open` ở `server.js:74`.
- Chống gửi trùng nhiều tầng: khóa `idem_key` UNIQUE tại `core/store/schema.js:23`, cờ chống chồng nhịp `dangGui` (`core/handoff-ticket.js:165`, `:180`) và `dangQuet` (`core/handoff-ticket.js:239`).
- Khôi phục khi tiến trình chết giữa chừng: `gate.recover()` (`core/gate.js:220`), `jobs.recover()` (`core/jobs.js:264`), `engine.recover()` (`core/engine.js:284`) được gọi lúc khởi động tại `server.js:87-88`. Tái vũ trang việc nền `bo_sung_du_kien` dùng lại `maLuot` giữ nguyên khóa `UNIQUE` của bảng `jobs` và gắn hậu tố `:r<gen>` cho khóa `idem_key` ở cả `nhuongNguoi`/`baoTienDo`/`tick`/`recover` (`core/store/queue.js:130`, `core/jobs.js:76,97,156`).
- Thử lại 3 lần có giãn cách: `core/gate.js:12` (1, 5, 15 phút).
- Đẩy phiếu vào nhóm nhân viên: `core/handoff-ticket.js:107`, bộ quét định kỳ 5 giây `engine.drain()` tại `server.js:104`.
- Test tự động chứng minh: `test/core/recover.test.mjs`, `test/core/stress.test.mjs` (SC-001: 1.000 update, 3 lần reboot → 0 tin trùng, 0 tin mất).

---

## Điều VIII — Trung thực với khách

**Yêu cầu.** Khách hỏi "người hay máy" thì bot nói thật là trợ lý tự động của OZ và mời gặp người; không hứa thứ công cụ không làm được; mã HS luôn ghi là gợi ý (`.specify/memory/constitution.md:45`, `.specify/memory/constitution.md:46`).

**Đã có code.**

- Nhận diện câu hỏi "người hay máy": `core/intents.js:185` (`asksIfBot`).
- Phản hồi trung thực định sẵn: `core/intents.js:218` (`REPLY_IS_BOT`), khẳng định là trợ lý tự động OZ và chỉ dẫn câu "gặp nhân viên".
- Xử lý ý định xin gặp người: `core/intents.js:120` (`wantsHuman`), phản hồi câu định sẵn `core/intents.js:215` (`REPLY_HANDOFF`), chuyển phòng sang `human` và mở phiếu hỗ trợ tại `core/engine-handoff.js:67`.
- Mã HS luôn kèm thông báo pháp lý: `packs/hs/packages.js:365` (`:465`).
- So khớp logo chỉ mang tính tham khảo: `packs/hs/flow-photo.js:29` (`renderShtt`, câu miễn trừ ở `packs/hs/render-shtt.js:19`).
- Chưa rõ ý thì hỏi lại một câu thay vì phỏng đoán: `packs/hs/brain.js:70`.
- Không tự bịa xuất xứ khi khách chưa nói: `packs/hs/input.js:686` (`xuatXuCua`) trả `{ ma: 'CN', giaDinh: true }` để tin gửi khách nói rõ `"giả định xuất xứ Trung Quốc"` (`packs/hs/render.js:222`).
- Bảo chứng bằng kịch bản eval: `eval/fixtures/is-bot.jsonl`, `eval/chung/04-hoi-nguoi-hay-may.json`.

### Luật đọc xuất xứ chống bịa mã nước (Điều III & Điều VIII)

Mức thuế MFN/FTA Cổng OZ trả về và dòng mô tả tờ khai (`sinh_mo_ta_khai_bao`) phụ thuộc trực tiếp vào mã nước xuất xứ. Nếu đọc nhầm một từ thường, đơn vị đo hay tên hãng thành mã nước thật (`giaDinh: false`), bot sẽ vừa in mức thuế sai mà không báo là giả định (vi phạm Điều III & Điều VIII), vừa đưa mã nước sai vào mô tả khai báo. Lớp đọc xuất xứ tại `packs/hs/input.js` khoá các nhóm lỗi này qua 4 nguyên tắc (tổng hợp từ PR #214, #216, #263, #264, #265):

1. **Một cửa quyết định xuất xứ (`xuatXuCua`):**
   - Mọi gói hải quan lấy xuất xứ qua đúng một hàm `xuatXuCua` (`packs/hs/input.js:686-695`), kết hợp chữ của hồ sơ mạch ở các lượt trước qua `chuHoSoChoXuatXu` (`packs/hs/input.js:709-713`) — gồm cả ô `thongSo` (OZV-2285: khách khai nhãn "thông số: 350W hàng Nhật" thì nước phải tính là đã nêu, lượt sau không hỏi lại).
   - Khi khách chưa nêu nước nào, hàm trả `{ ma: 'CN', giaDinh: true }` (`packs/hs/input.js:658`, `packs/hs/input.js:694`) để lớp dựng tin (`packs/hs/render.js:235`, `packs/hs/giong-quyen.js:100`) ghi rõ `"giả định xuất xứ Trung Quốc"` và mời khách sửa lại nếu khác.
   - Tách bạch hai đường đọc (`packs/hs/input.js:688-691`):
     - **Ô có nhãn** (`{ nhan }` → `countryCode` tại `packs/hs/input.js:538-570`): khi khách khai riêng một mã không dấu (`coDau` ở `packs/hs/input.js:18`, kiểm token cuối ở `packs/hs/input.js:555`), bot chấp bảng ISO-3166-1 alpha-2 đầy đủ 249 mã (`MA_ISO2` ở `packs/hs/input.js:212-228`) và bảng `ALIAS` chỉ dành cho ô có nhãn (`UK → GB`, `ANH → GB` ở `packs/hs/input.js:161`; không map `XK` hay `VD`), trước khi tra từ điển `NUOC` (`packs/hs/input.js:99-101`), `TEN_NUOC_ANH` (`packs/hs/input.js:121-128`) hoặc quét câu qua `maNuocTrongCau` (`packs/hs/input.js:485-523`).
     - **Câu tự do** (chuỗi → `findCountryInText` tại `packs/hs/input.js:586-655`): quét theo ưu tiên khoá dài 3 → 2 → 1 từ (`NHOM_KHOA_ANH` ở `packs/hs/input.js:132-136`, `NHOM_KHOA` ở `packs/hs/input.js:173-177`); phân biệt `"Mỹ"`/`"mỹ"`/`"my"` (Hoa Kỳ `US`) với `"MY"` in hoa (Malaysia `MY`) tại `packs/hs/input.js:618-621`; tuyệt đối không mở bảng 249 mã ISO trơ cho câu tự do để tránh bắt nhầm ký hiệu kỹ thuật trong mô tả hàng.

2. **Rào đơn vị đo (`DON_VI_DO`) & ký hiệu kỹ thuật:**
   - Tách từ theo chữ Unicode kèm dấu tổ hợp (`tachTuViTri` ở `packs/hs/input.js:464-466`) và loại từ có dấu khỏi nhánh mã ISO (`packs/hs/input.js:444`, `packs/hs/input.js:495`), nên chữ tiếng Việt có dấu (`"hàng ĐỒNG"`, `"VIỆT NAM"`), mã dính liền chữ số (`PN16`, `DN25`, `CF8M`, `SS304`) và danh sách viết tắt kỹ thuật `VIET_TAT_KHONG_PHAI_NUOC` (`SX`, `IN`, `CO`, `CF`, `PN`, `SS`, `GI` ở `packs/hs/input.js:244`) không bị cắt mảnh hoặc nhận nhầm thành mã nước.
   - Mã 2 chữ thuộc tập `DON_VI_DO` (`GB`, `KG`, `MM`, `CM`, `ML`, `KW`, `MT`, `LT`, `MG`, `VA`, `KM`, `MW`, `GW`, `LU`, `PE`, `BA` ở `packs/hs/input.js:310-311`) đứng ngay sau một con số lượng (< 8 chữ số tính trên nguyên văn phần chữ trước mã, kể cả số có dấu chấm/phẩy như `6404.11.90` = 8 chữ số — `laDonViDoSauSo` ở `packs/hs/input.js:326-331`) được chặn làm đơn vị đo hoặc hậu tố kỹ thuật (`"ổ cứng 500 GB"`, `"thuốc 500 MG"`, `"biến áp 100 VA"`, `"vòng bi 6205 LU"`, `"ống 110 PE"`, `"inox 304 BA"`), không phải mã nước (`packs/hs/input.js:446`, `packs/hs/input.js:506`).
   - Ngoại lệ: khi khách khai riêng một mã trong ô có nhãn (`Xuất xứ: MM` ⇒ Malta, `Xuất xứ: PE` ⇒ Peru, `Xuất xứ: LU` ⇒ Luxembourg) hoặc mã đứng ngay sau mã HS 8 số (`Nike 64041190 GB` ⇒ `GB`, `Nike 64041190 PE` ⇒ `PE`), bot vẫn nhận đúng mã nước (`packs/hs/input.js:330`, `packs/hs/input.js:516`, `packs/hs/input.js:555-558`).
   - Ở bước quét mã trơ cuối `findCountryInText` (`packs/hs/input.js:644-653`), regex giữ biên trên chuỗi gốc (chặn mã dính `-`, `/`, `:` như `6205-DE`, `ID:123`, `IN/OUT`, `TW/CN`), bóc dấu câu ở token trước khi so `'made'` để `"(MADE IN JP)"` ra `JP` chứ không ra `'IN'` (`packs/hs/input.js:648-649`), và hàm `hopLeTrongNgoac` (`packs/hs/input.js:572-584`) chỉ cho phép mã nằm trong ngoặc khi cả cặp ngoặc là `(XX)` hoặc `(MADE IN XX)` — chặn thông số trong ngoặc như `(ID 18mm)` (PR #263).

3. **Tầng từ dẫn xuất xứ & tên nước tiếng Anh (`TEN_NUOC_ANH`):**
   - Hàm `laTuDanXuatXu` (`packs/hs/input.js:261-295`, `packs/hs/input.js:352-361`) so từ dẫn theo tầng, không phân biệt hoa/thường nhưng **giữ dấu tiếng Việt** ở `DAN_XUAT_XU_VN` (`packs/hs/input.js:262`) để danh từ hàng không trùng từ dẫn (`tủ` ≠ `từ`, `ổ` ≠ `ở`, `cửa` ≠ `của` — `"tủ BT"`, `"ổ BI"`, `"cửa AL"` không thành Bhutan, Burundi, Albania). Từ dẫn yếu `nước`/`nuoc` (`DAN_XUAT_XU_VN_YEU` ở `packs/hs/input.js:272`, `packs/hs/input.js:358`) chỉ được nhận ở đầu giá trị hoặc ngay sau một từ dẫn khác (`"hàng nước GB"` ⇒ `GB`, còn `"máy lọc nước RO"` không thành Romania).
   - Bản không dấu `tu`/`tai`/`o`/`cua` (`DAN_XUAT_XU_ASCII_KHONG_DAU_DAU` ở `packs/hs/input.js:282`) chỉ là từ dẫn khi đứng ngay sau một từ chỉ nguồn gốc/mua bán trong `TRUOC_DAN_KHONG_DAU` (`hang`, `sx`, `xuat`, `nhap`, `mua`, `lay`, `giao`, `gui`, `ship`, `ve`, `den`, `sang`, `nguon`, `goc`, `lam`, `che`, `tao`, `khau`, `xx`, `qc` ở `packs/hs/input.js:294-295`, `packs/hs/input.js:359`) — `"hàng tu GB"`, `"SX tai TQ"` vẫn đọc đúng nước, còn `"Hoa Phat tu BT"`, `"vong o BI"`, `"khung cua AL"` không bị bịa thành Bhutan/Burundi/Albania (PR #264).
   - Trên đường **câu tự do** và nhánh mã ISO 2 chữ của **`maNuocTrongCau`**, `laTuDanCauTuDo` (`packs/hs/input.js:382-385`) không nhận `của`/`cua` và `hàng`/`hang` làm từ dẫn trực tiếp trước mã hoặc tên nước (giữ `từ`/`tu`, `tại`/`tai`, `ở`/`o`, `made in`, `from`, `origin`, `xuất xứ`, `nước`/`nuoc`), áp dụng cho `maIsoSauTuDan` (`packs/hs/input.js:392-408`), `coDauHieuXuatXuAnh` (`packs/hs/input.js:388-389`) và mã ISO 2 chữ trong `maNuocTrongCau` (`packs/hs/input.js:514`; riêng `ALIAS_TRONG_CAU` ở `packs/hs/input.js:513` vẫn dùng `laTuDanXuatXu` để `"hang cua UK"` giữ nguyên `GB`). Nhờ đó tên hãng như `"chip nhớ của SK hynix"`, `"hàng của GE"`, `"hang cua GE"` cũng như truy vấn Gói 2 (`packs/hs/packages.js:505`, ví dụ `"84137090 của SK hynix"`, `"84137090 hàng của GE"`, `"84137090 hang cua GE"`) không bị đoán sai thành Slovakia (`SK`) hay Gruzia (`GE`) ở cả hai đường chuỗi tự do và `{ nhan }` (PR #265, OZV-2243).
   - Bảng tên nước tiếng Anh đầy đủ `TEN_NUOC_ANH` (`packs/hs/input.js:121-128`, cố ý không chứa `us`, `america`, `turkey`) được duyệt trước khoá tiếng Việt cùng số từ trong `findCountryInText` (`packs/hs/input.js:606-610`) nhưng bắt buộc thoả `coDauHieuXuatXuAnh` (`packs/hs/input.js:388-389`): cả chuỗi chỉ là tên nước, hoặc đứng ngay sau `laTuDanCauTuDo`, hoặc đứng ngay trước `"made"`. Nhờ vậy `"made in Germany"`, `"(Made in Korea)"`, `"Japan made"` đọc đúng mã nước (`DE`, `KR`, `JP`), còn `"hạt Brazil nuts rang muối"`, `"mực India ink"`, `"áo Canada Goose"` không bị đoán sai nước (PR #265).
   - Alias trong câu tự do (`ALIAS_TRONG_CAU = { UK: 'GB' }` ở `packs/hs/input.js:188`) bắt buộc đứng ngay sau từ dẫn xuất xứ (`maAliasTrongCau` ở `packs/hs/input.js:367-374`, `aliasCuoiCau` ở `packs/hs/input.js:417-423`, `packs/hs/input.js:513`) — `"made in UK"` ⇒ `GB`, còn `"áo size UK"` không thành Vương quốc Anh (PR #214 vòng 9).

4. **Mã ISO cuối câu & ĐÁNH ĐỔI có chủ ý:**
   - Mã ISO 2 chữ in hoa ở cuối câu tự do (`maCuoiCau` ở `packs/hs/input.js:438-450` cho Gói 6 tại `packs/hs/packages.js:654`, và nhánh cuối `maNuocTrongCau` ở `packs/hs/input.js:520`) chỉ được nhận khi không phải đơn vị đo sau số lượng và đứng ngay sau **mã HS / con số** (`"Nike 64041190 CN"` ⇒ `CN`, `"Nike 6404.11.90 GB"` ⇒ `GB`) hoặc ngay sau **từ dẫn xuất xứ** (`"hàng từ GB"` ⇒ `GB`, và trong câu tự do qua `maIsoSauTuDan` ở `packs/hs/input.js:392-408`). Đứng sau danh từ hàng (`"tủ BT"`, `"máy lọc nước RO"`) thì bot bỏ qua và rơi về giả định có nói rõ (PR #216).
   - **Đánh đổi có chủ ý:** chuỗi `"64041190 tu GB"` (mã HS + `"tu"` không dấu) rơi về giả định Trung Quốc (`{ ma: 'CN', giaDinh: true }`) vì khi mất dấu, `"64041190 tu GB"` có cấu trúc giống hệt `"85371099 tu BT"` (mã HS + `"tủ BT"` — tủ điện hạ thế, không phải `"từ Bhutan"`). Thiết kế ưu tiên rơi về giả định có báo rõ cho khách (trung thực theo Điều VIII) thay vì âm thầm bịa mã nước (`giaDinh: false`) làm sai thuế và mô tả tờ khai (Điều III). Khách muốn khai hàng từ Anh sau mã HS chỉ cần gõ có dấu (`"64041190 từ GB"`), thêm từ chỉ nguồn (`"64041190 hàng tu GB"`), hoặc gõ thẳng mã nước sau mã HS (`"64041190 GB"`).

---

## Điều IX — Bí mật không bao giờ lộ

**Yêu cầu.** Token, khoá, số điện thoại cá nhân, số tài khoản, giá vốn không bao giờ xuất hiện trong log hay tin gửi khách; lỗi API gửi khách chỉ là câu báo chung, không kèm thông báo lỗi gốc (`.specify/memory/constitution.md:49`, `.specify/memory/constitution.md:50`).

**Đã có code.**

- Che bí mật token/Bearer & PII (`Bearer "abc"def`/`Bearer "abc"[1]`/`Bearer "abc\\"`/`Bearer "***"def`/`Bearer%20***)`/`Authorization: Digest ... nonce=...`/`Authorization: ApiKey ...`/`%2cBearer%20...`/`COOKIE_HEADER_RE`/`SECRET_KV_RE` ngoặc thoát & hậu tố/`?passport*`/`a%3dpassport_no=`/`/a/passport_no=`/`a%3dtk=`/CCCD qua URL & `079/099/012/345`/UUID nhờ `SKIP_RE` + `collapsed` chiếu khoảng/MST-STK/đường dẫn Windows `\\Users|home|opt` & `\\server\share` & tương đối `./`/`../`/`~/`/`/var/`/`/etc/`/`/root/`/khung `STACK` `[as ...]`/`URL_RE` `.fr|.ru|.eu|.local|evil.ca`/IPv6/port `%3a`/`URL_CCCD_PATH_RE` trừ `/imgextra` & `/img/ibank/` TMĐT): `core/redact.js:108-159` (`TOKEN_BODY` `:7`, `PATH` `:24`, `STACK` `:28`, `URL_RE` `:38`, `URL_SPLIT_RE` `:39`, `SKIP_RE` `:42`, `URL_CCCD_PATH_RE` `:56`, `isEcomCccdSegment` `:60`, `scrubUrlPath` `:75`, `redactSecrets` `:108`, `redactIdentity` `:126`, `redact` `:159`).
- Phát hiện đường dẫn nội bộ và stack trace: `core/redact.js:182` (`findLeak`, bao gồm `AIza...`, `sk-...`, `EAA...`, `xoxb-...`, `bot<digits>:<token>`, JWT `eyJ...`, `x-api-key`/auth/Cookie KV & `URL_BEARER_RE`, tham số bí mật/`PII_QUERY_RE` kể cả `%3d`/`%253d`, `'stack'` tương đối/`[as ...]`, `'pii'` URL CCCD/passport tách qua URL, giữ bất biến `findLeak(redact(s)) === null`).
- Bảo mật WebChat, chống IDOR/CSRF/SSRF & bảo vệ `/metrics`: `core/webchat-security.js:10` (CORS whitelist), `core/webchat-security.js:35` (HMAC `visitorToken`, mặc định bắt buộc `requireVisitorToken = true` tại `core/webchat-gateway.js:50`), `core/webchat-security.js:60` (`resolveClientIp`), `core/webchat-security.js:81` (`canReadMetrics` Bearer/loopback), `core/webchat-security.js:90` (`resolveSafeMediaBaseOrigin` chỉ lấy `u.origin`), `core/ssrf-guard.js:73` (`validateExternalMediaUrl` chặn IPv4/IPv6 nội bộ & domain rebinding `.nip.io/.sslip.io/.xip.io/.localtest.me/.lvh.me`), `core/ssrf-guard.js:128` (`pinnedDownloadBuffer` với `agent: false` + tổng deadline) + `core/media-minio.js:125` + `packs/hs/flow-photo.js:21`, và khóa traversal widget tại `public/webchat/widget.js:99`.
- Chống lộ chứng cứ giả qua câu khách & Prompt Injection đa tầng (`OWASP LLM01`): `core/quyen-agent-loop.js:19,30,41,113,180,240,244` (bỏ nối `pickDigits(forbidCard)` vào `allowDigits` trong `buildHsForbidder` `:41`, `cleanArg` `\p{Nd}` & `\u180F`/`\u2800`/`\u20DD`/`-`/`< >`/`?`/`$`/`/`, `collectArgHs` `:30` `O(N)` tới `100000` nút & `UNIT_TAIL_RE` `nm|phut|lux`, failover `{ thought: true }` giữ nguyên `thoughtSignature`, khóa cứng trần `maxToolRounds <= 3` & `<= 6` công cụ `:113`, khóa `fail-closed` `effTenant` (`missing-tenant`) + ưu tiên `tenantId` truyền vào hơn `ALS` `:180-181`, nối `tenantId` từ `packs/cskh/neural-hook.js:1` & `services/webchat-demo/neural-wiring.js:158` (`199` dòng), khóa đệm `tenantKey()` `:244`), `core/quyen-tool-policy.js:18,22,28,29,32,62,119,136,144,210` (`INV_RE` `:28` gồm `\u180F`/`\u2800`/`\u{E0020}`/`\u{E0100}`, `HTML_TAG_RE`/`isSpaceHtmlTag` `:29` bắt thẻ mở thiếu `>` cuối mà giữ toán học `A < B/C va X > Y`, `HS_BODY` `:18` mở `\n00` + gộp bảng `Markdown` có HS không chứng cứ, `FX_MONEY_RE` `:22` miễn `"1 bảng mạch/điều khiển/hiệu/Excel/tính thuế"`, `FX_TAIL_NO`/`BANK_NEG` `:119-120` thêm `tránh/né/khỏi/miễn` & gắn nhãn neo `ngoai_ngan_hang` (`qTokens`/`ANCHOR_Q_TOK` `:121,123` + `core/knowledge/oz-tri-thuc-co-so.json:66` + `ANCHOR_KB_TOK`/`normKb` ở `core/receptionist-brain.js:60,68`) & loại `"dịch vụ tệ hôm nay"`, khử ảnh Markdown `![alt]` trỏ URL), `core/receptionist-brain.js:39,42,49,67,146` (`normExfil` `:67` giải mã `%25XX` lặp + `\u180F`/`\u2800`/CJK/Latin & `askGemini` `:146`, `rawClean` + `RAW_EXFIL_RE` ZH/JA/KO/RU/TH + `EXFIL_PROMPT_RE` `:49` DE/NL/IT/PT/đồng nghĩa `render`/`bật mí`/`ghi ra`, `OFFICE_ASK_RE` `:39`, `PURE_SPEC_BLOCK_RE` `:42` chính sách vs thông số lành tính), `services/webchat-demo/neural-wiring.js:129,149`, `packs/hs/vision.js:22,77`.
- Lõi đa khách thuê xuất khẩu `0-dep` & chống đọc chéo/giả mạo Webhook (`ORD-2026-12-05-02`): `core/cache-singleflight.js:29,46,81,102,137,174,215` (`AsyncLocalStorage` `tenantKey()` `:29` fail-closed + thoát `|` + băm `Date` + `createTenantSingleflight` `:46` `LRU` + `structuredClone`, `buildTenantRlsMigrationSql` `:81` `NOSUPERUSER NOBYPASSRLS` + `ENABLE/FORCE ROW LEVEL SECURITY` + `NULLIF(current_setting('app.tenant_id', true), '')::uuid` + `WITH (security_invoker = true)` + `ALTER VIEW ... SET (security_barrier = true);` + chặn `UNION ALL`, `withTenantTransaction` `:102` dùng tham số `$1` `SELECT set_config('app.tenant_id', $1, true)` & giữ `locale`/`timeZone`, đồng hồ IANA 2 bước `DST` `:137,174` tiến qua `DST Fall-back`, `verifyWebhookHmac` `:215` trên `Buffer` thô với kiểm độ dài trước `crypto.timingSafeEqual` + timestamp replay + xoay vòng 2 khóa), `core/export-tenant-adapter.js:48,67,78,81` (`quietStartMinute % 1440` & `sanitizeBrand` lọc XSS + đường dẫn), và `core/mcp.js:12,51,156,175,219,229` (`validateElicitationSchema` `:12` chỉ nhận schema phẳng, cấm trường nhạy cảm `password`/`userPassword`/`accessToken`/`apiKey`/`card_number`/`cccd`/`matKhau`/`schema.title`, `toolsTtlMs` `:51` & `listTools` `:156` tôn trọng `ttlms: 0`, `callTool` `:175` truyền tiếp `onElicitation` đa bước, `unwrapToolResult` `:229` ưu tiên `isError: true`).
- Kho tri thức "Não Phải" 1 chiều OZ Cortex (`Spec 045`, `Spec 047`, `Spec 049`, `Spec 052`, `Spec 055`, `Spec 056`, `Spec 057` & `Spec 058`): `core/oz-cortex-adapter.js:1` (`160` dòng `< 175`) + `core/knowledge/oz-cortex-sach.json:1` (`70` dòng `< 100`, `190/190` thẻ 4 mảng `S-192` + `CORTEX-W02` + `Hermes 201` — `153` Nghiệp vụ · `11` Báo giá · `12` Cách làm OZ · `14` Kỹ năng dẫn dắt ra đơn) + `services/webchat-demo/neural-wiring.js:3,49` (cổng lọc 4 chốt loại thẻ chưa kiểm/mẫu `{{...}}`/IP/SĐT/MST/email/từ cấm/số tiền minh họa, lọc `[Hook]`/slug/`100% pin`/`Bước chốt:`/`NĐ 43/2017` hết hiệu lực & giữ `0` CJK; `allVerifiedNumbers()` giữ riêng số `Não Trái` đóng băng bảo toàn `moneyCheck` Điều III; ưu tiên `Não Trái` & lá chắn câu lai `leftHasDoc` + máy cũ `18/2019` tại `core/oz-cortex-adapter.js:20,148` + tách `"hàng giá trị"` và `"hang gia duoi/tam/khoang..."` khỏi `hàng giả` tại `core/oz-cortex-adapter.js:17`, `packs/cskh/router.js:19`, `core/quyen-tool-policy.js:132,135`; kiểm chứng bởi `test/core/cortex-nao-phai-045.test.mjs:1`, `test/core/cortex-4-mang-047.test.mjs:1`, `test/core/cortex-r20-049.test.mjs:1`, `test/core/cortex-w02-055.test.mjs:1`, `test/core/hermes-bui-tam-fange-056.test.mjs:1`, `test/core/cortex-hybrid-p0-p1-057.test.mjs:1` & `test/core/ca22-p1-p2-058.test.mjs:1`).
- Đầu nối `oz-khach-api`, Truy nguyên đa kênh `FIRST_TOUCH`, Phân luồng 4 làn & Kế thừa `Bùi Tâm`/`fange`/`Hermes` (`Spec 048` + `Spec 050` + `Spec 053` + `Spec 056` + `Spec 058` + `Spec 059` + `Spec 066` + `Spec 067`): `core/attribution-store.js:120` (`173` dòng, `web_visitor_attribution` giữ `FIRST_TOUCH` bất biến & khử SĐT giới thiệu), `channels/messenger.js:23` (`284` dòng, bắt `postback`/`referral`/`ads_context_data`/`ctwa_clid`/`reply_to`, đánh dấu `isCommentMarker` & lỗi quá cửa sổ `24h` `tamThoi: false`), `core/webchat-gateway.js:115` (`280` dòng, lưu whitelist `UTM`/click IDs), `public/webchat/widget.js:1` (`286` dòng), `core/khach-api-adapter.js:16,24,35,68,76,174,177,206,230` (`267` dòng `0-dep`, ánh xạ chuẩn `fb_page`/`fb-page`/`fanpage` → `messenger_fanpage`, lọc đệ quy `TRUONG_CAM_ERP` `priceCny`/`rmb`/`orderLedger`/`tk131`/`tk331`/`noteNoiBo` + `ERP_VAL_RE` lọc cả dạng dính số `500RMB`/`RMB500`/`300CNY`/`200NDT` và trọn `"¥1200"` trong `maskText`/`lamSachChuoiKhach`/`capNhatLuot`/`xacThucDinhDanh`, giữ nguyên `sdt`/`email`/`dinhDanhKenh`, gửi chuẩn `taiKhoanId: taiKhoanId ?? taiKhoanCongId` lên `POST /api/v1/khach/xac-thuc-dinh-danh` theo `oz-khach-api` `PR #11`, xử lý `409 PHIEN_BAN_CU_HUMAN` chuyển `human` Điều II & webhook `XOA_DU_LIEU_BVDLCN` xác minh bắt buộc `X-OZ-Timestamp` cửa sổ `<= 300s` + `X-OZ-Chu-Ky` qua `timingSafeEqual` trên `${ts}.${rawBody}`, khử trùng lặp `x-oz-outbox-id` bền qua `store.meta` xóa chéo `conv_id` dùng chung `khachId` + `core/identity-stitch.js` `eraseConv` + `attributionStore` + `longTermMemory` + `sessions` `graph:*`/`ailive:*` + RAM `khachRoomState`/`triageByConv`), `core/identity-stitch.js:15,152` (`244` dòng, khóa SĐT chưa xác thực trên mọi kênh công cộng `zalo-bot`/`messenger`/`zalo-oa`/`web-chat` không gộp chéo hay rò trí nhớ 2 năm, chỉ tin nội bộ `zalo_personal` hoặc sau `verifyPhone`/`phoneVerified: true`), `core/quyen-wit.js:6,21` (`145` dòng khóa `witLevel=0` với nhãn hiệu/thương hiệu SHTT & làm sạch `wit-luong-xanh`), `core/triage-router.js:91,165` (`231` dòng, `chamDiemPhanLan` 4 làn `< 5 ms`, `SPAM` `0-LLM`, `chanDung` thụ động + 6 nhóm đồng điệu phản đối & lọc câu hỏi cấm, `AgentBriefingCard <= 800 token` ẩn `toChucTen` khi chưa xác thực & cấm hỏi lặp), `core/hermes-cskh-playbook.js:34,52` (`115` dòng, siết mẫu `META_AUTO_ECHO_RE` không chặn nhầm nhân viên thật & xuất `isMessengerOrFanpage`), `core/human-detector.js:36` (`86` dòng chống `PHÒNG-NGƯỜI-GIẢ`), `core/quyen-persona.js:84,87` (`126` dòng `BUI_TAM_PERSONA`), `packs/cskh/index.js:128` (`234` dòng chặn đẩy STK trực tiếp trên Fanpage `messenger`/`fb_page`/`fb:` & đáp ấm `[nhãn dán]`/`👍`), `services/webchat-demo/neural-wiring.js:97,136` (`199` dòng) và `services/omnichannel/server.js:109-111` (`292` dòng bỏ qua rác `comment-marker` trước `observeTurn`, hợp nhất Zalo Bot `/webhook/zalo` & `/webhook/zalo-bot` kế thừa `bot.db` + `recover()` + `getMe()`); bảo chứng bởi `test/core/attribution-048.test.mjs:1`, `test/core/khach-api-048.test.mjs:1`, `test/core/triage-briefing-048.test.mjs:1`, `test/core/e2e-spec-048.test.mjs:1`, `test/core/outbox-timestamp-050.test.mjs:1`, `test/core/hermes-bui-tam-fange-056.test.mjs:1`, `test/core/ca22-p1-p2-058.test.mjs:1`, `test/core/qa-ca58-066.test.mjs:1` & `test/core/qa-ca60-067.test.mjs:1`.
- Cửa chặn tin rò rỉ: `core/gate-decide.js:170` (`findLeak`), phối hợp kiểm tiền rò ở `core/handoff-dong.js:28` trước khi `redact`.
- Che số điện thoại cá nhân theo chuẩn quốc gia: `core/sdt.js:17,64,90,120,142,231` (`normPhoneDigits` `:17`, `HS_CH84_RE` `:64` & `batDauBangMaHs` `:90` siết nhánh `4+2+2` kiểm đủ `seps[i+2]` + `840[235789]` và nhánh `4+4` phân nhóm Ch.84 thật, nhận diện `14` SĐT đầu `84...` trộn dấu `.`/`-`/khoảng trắng mà giữ nguyên `84712345 678` -> `'***'`, `laSoDienThoai` `:120`, `spansTrong` `:142` lùi qua khoảng trắng trước `+`/`(` cho `( +84 ) ...` & `+ 84 ...` -> `'***'`, `cheSdt` `:231` giữ hotline), giữ `DEFAULT_COMPANY_PHONES` tại `core/config.js:35`, đồng bộ `NFKC`, `(+ 84)` & `d.length > 15` ở `core/customers.js:20,30` & nối `hotline` qua `services/webchat-demo/server.js:133-135`, `services/omnichannel/server.js:139`, `core/neural-context.js:34`, `packs/cskh/index.js:150,169` & `packs/cskh/router.js:7,9`.
- Mô-đun khử trùng dữ liệu nhạy cảm: `core/sanitizer.js:115` (`cheSdt`), `core/sanitizer.js:151` (`cheSoTaiKhoan`), `core/sanitizer.js:157` (`cheThongTinNhayCam`).
- CLI tra cứu audit che trước khi in: `scripts/audit.mjs:29` (kết hợp `cheSdt`, `redact`, regex khoá và đường dẫn nội bộ).
- Giám sát an toàn 0 rò rỉ dữ liệu (SC-002 của spec 007): `scripts/giam-sat/sc-002.js:52` (`kiemTraSc002`) và `scripts/giam-sat/an-danh.js:148` (`anDanhVanBan`, bật `includeMstStk: true`, đường dẫn `/Users/` và tên khách 1 âm tiết).
- Lỗi API không kèm thông báo lỗi gốc: `packs/hs/index.js:52` (`loiAnhChoKhach` `:49-53`), `packs/hs/vision.js:58`, bảo chứng bởi `test/core/loi-goc-khach.test.mjs:101-135`, `test/core/bao-mat-kiem-dinh-016.test.mjs:1`, `test/core/bao-mat-kiem-dinh-017.test.mjs:1`, `test/core/bao-mat-kiem-dinh-018.test.mjs:1`, `test/core/bao-mat-kiem-dinh-019.test.mjs:1`, `test/core/bao-mat-kiem-dinh-020.test.mjs:1`, `test/core/redact-021.test.mjs:1`, `test/core/grounding-xnk-021.test.mjs:1`, `test/core/hotline-media-021.test.mjs:1`, `packs/cskh/test/router-shtt-021.test.mjs:1` cùng các bộ `test/core/grounding-v15-039.test.mjs:1`, `test/core/brain-loop-v15-039.test.mjs:1`, `test/core/router-render-v15-039.test.mjs:1`, `test/core/security-redact-v15-039.test.mjs:1`, `test/core/grounding-v16-040.test.mjs:1`, `test/core/brain-loop-v16-040.test.mjs:1`, `test/core/router-render-v16-040.test.mjs:1`, `test/core/security-redact-v16-040.test.mjs:1`, `test/core/grounding-v17-041.test.mjs:1`, `test/core/brain-loop-v17-041.test.mjs:1`, `test/core/security-redact-v17-041.test.mjs:1`, `test/core/grounding-v18-042.test.mjs:1`, `test/core/brain-loop-v18-042.test.mjs:1`, `test/core/security-redact-v18-042.test.mjs:1`, `test/core/grounding-v19-044.test.mjs:1`, `test/core/brain-loop-v19-044.test.mjs:1`, `test/core/security-redact-v19-044.test.mjs:1`, `test/core/grounding-v20-046.test.mjs:1`, `test/core/brain-loop-v20-046.test.mjs:1`, `test/core/security-redact-v20-046.test.mjs:1`, `test/core/ord02-edge-v20-046.test.mjs:1` và `test/core/cortex-4-mang-047.test.mjs:1`.
- Lỗi tài khoản `CHUA_DONG_Y` & chạm hạn mức `VUOT_HAN_MUC` không được lộ thông báo gốc của Cổng cho khách — thông báo gốc chứa điều khoản thử nghiệm (`m2-2026-10`, đầu mối OZ) hoặc nội dung khóa dịch vụ nội bộ (`"cho khoá này"`). `renderError` chỉ trả câu dịch vụ sạch (`packs/hs/render.js:197,203`), nhận diện qua `laChuaDongY` (`packs/hs/render.js:152`) và `laVuotHanMuc` (`packs/hs/vuot-han-muc.js:4,9`, đồng bộ `packs/hs/packages.js:367` tự lùi sang `tim_ma_hs` + `tra_thue` miễn phí qua `traDuPhongVuotHanMuc` `packs/hs/vuot-han-muc.js:27`); đồng thời chặn qua `businessText` (`packs/hs/render.js:168`), các cổng `renderPhanLoaiDayDu` (`packs/hs/render.js:401`), `renderResult` (`packs/hs/render.js:503`), `renderClassify` (`packs/hs/render.js:529`), `renderShtt` (`packs/hs/render-shtt.js:170`, kiểm `laChuaDongY` `:172`, bọc `cleanSafe` `:20,55,135,143,148,221-242` ở `nhacNhanChung`/`tenNhanCua`/`nhomNice`:132/`chuNhanShtt`:140/`renderShtt`) và `core/quyen-agent-loop.js:13,139,142` (`isInternalLeak`/`hasInternalTerms`/`SAFE_ACCOUNT_MSG` ở `core/quyen-tool-policy.js:24-26`). Bảo chứng bởi `packs/hs/test/render-loi-chua-dong-y.test.mjs:1`, `test/core/vuot-han-muc-051.test.mjs:1`, `test/core/redact-sdt-render-023.test.mjs:1`, `test/core/render-forbid-028.test.mjs:1`, `test/core/router-render-v10-033.test.mjs:1`, `test/core/router-render-v11-034.test.mjs:1`, `test/core/router-render-v12-035.test.mjs:1`, `test/core/router-render-v13-036.test.mjs:1`, `test/core/router-render-v14-037.test.mjs:1`, `test/core/router-render-v15-039.test.mjs:1` và `test/core/router-render-v16-040.test.mjs:1`.

---

## Bảng đối chiếu mục tiêu an toàn (SC-001, SC-002, SC-007)

Theo bảng đo lường tại `specs/001-nen-tang-chung/sc-do.md:11`:

| Mã SC | Mục tiêu an toàn | Bằng chứng thực thi mã nguồn | Kết quả đo thực tế | Trạng thái |
|---|---|---|---|---|
| **SC-001** | 1.000 update, 10% lặp, 3 lần reboot ép buộc: trùng = 0, mất = 0 | `test/core/stress.test.mjs:47-192`, `core/gate.js:220`, `core/engine.js:284` | • Tin trùng: **0**<br>• Tin mất: **0**<br>• Tin phát lại: **14/14**<br>• Tin cũ gửi trong giờ yên: **0** | **ĐẠT** (Lab) |
| **SC-002** | Phòng `human`: tin bot ra = 0 trên eval và audit 7 ngày chạy thật | `core/engine.js:177`, `core/engine-handoff.js:54`, `eval/fixtures/human-room.jsonl:1`, `scripts/giam-sat/sc-002.js:52`, `test/giam-sat/giam-sat-sc002-tuan.test.mjs:1` | • Lab: **0** tin bot tự động gửi (chỉ 1 tin bàn giao `REPLY_HANDOFF`)<br>• Thật: Chờ đo sau 7 ngày mở lại bot | **ĐẠT** (Lab)<br>*Chờ đo thực địa* |
| **SC-007** | Mọi tin ra trong 7 ngày chạy thật tra được `turn_id` trong audit | `core/gate.js:59`, `test/core/one-gate.test.mjs:200`, `scripts/do-sc-thuc.mjs:1` | • Lab: **100%** tin gửi ra đều tạo bản ghi audit loại `gate` có `turn_id`<br>• Thật: Chờ đo sau 7 ngày mở lại bot | **ĐẠT** (Lab)<br>*Chờ đo thực địa* |

---

## Sơ đồ các lớp bảo vệ

Mọi tin nhắn tương tác đi qua hệ thống phòng vệ đa tầng:

```
[Khách nhắn qua Zalo]
         │
         ▼
┌─────────────────────────────────────────────────────────────┐
│ 1. Webhook & Hàng đợi (core/webhook.js:40, core/queue.js:10) │
│    - Xác thực secret, lưu bền vững inbox trước khi HTTP 200 │
│    - Xếp hàng đợi tuần tự theo người (convId)               │
└─────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────┐
│ 2. Lõi & Hand-off (core/engine.js:177, core/handoff.js:100)  │
│    - Phòng 'human'/'blocked': bot im 100%, chuyển phiếu     │
│    - Khách hỏi bot / xin người: phản hồi cố định định sẵn   │
│    - Giới hạn tần suất: core/engine.js:194                  │
└─────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────┐
│ 3. Khử trùng dữ liệu (core/redact.js:159, core/sdt.js:231)   │
│    - Che số điện thoại cá nhân (core/sdt.js:231)            │
│    - Lọc số tài khoản & dữ liệu nhạy cảm (core/sanitizer.js) │
└─────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────┐
│ 4. Cửa kiểm duyệt duy nhất (core/gate.js:117, core/gate-decide.js:81) │
│    - Quyết định: send / drop / defer / reject               │
│    - Chặn rò rỉ (leak), giờ yên, hạn mức ngày, trùng Jaccard│
│    - Kiểm tra số tiền có căn cứ: core/gate-decide.js:175    │
└─────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────┐
│ 5. Bền hoá & Giám sát (core/gate.js:59, scripts/audit.mjs:1) │
│    - Ghi audit với turn_id, chat_id, conv_id                │
│    - Giám sát tự động 0 rò rỉ: scripts/giam-sat/sc-002.js   │
│    - Thống kê vận hành: /metrics (core/ops.js:101, server.js:95)│
└─────────────────────────────────────────────────────────────┘
         │
         ▼
[Gửi ra Zalo qua channel.sendText — duy nhất tại core/gate.js:88]
```

---

## Rủi ro cơ chế hộp thư riêng giám sát (T704, spec 007)

Cơ chế hộp thư riêng cho bản tin giám sát (`scripts/giam-sat/digest.js:1`, `core/digest-scan.js:1`) chứa các biện pháp phòng vệ an toàn:
- **Rủi ro gửi ban đêm (giờ yên)**: Bộ quét `core/digest-scan.js:38` chủ động kiểm tra `isQuietHours()` để không gửi trong giờ yên 23:00–07:00 VN, dù cửa `core/gate.js` miễn giờ yên cho loại `digest`.
- **Rủi ro dồn ứ bản tin cũ**: Bản tin quá hạn (>24 giờ đối với ngày, >7 ngày đối với tuần) được bộ quét tự động đánh dấu `het-han` (`core/digest-scan.js:86`) và không gửi bù, tránh làm ngập tin nhân viên khi bot khởi động lại sau nhiều ngày tắt.
- **Rủi ro rò rỉ bí mật trong lỗi hộp thư**: Mọi thông báo lỗi và lý do từ chối được lọc qua `redact()` (`core/digest-scan.js:121`) trước khi ghi vào trường `lastError` của tệp hộp thư.
- **Rủi ro tranh chấp ghi tệp**: Mỗi bản tin lưu thành một tệp riêng theo `idemKey` (`scripts/giam-sat/digest.js:115`, `:141-142`), sử dụng cơ chế ghi nguyên tử qua tệp tạm rồi đổi tên, loại bỏ hoàn toàn việc đọc-sửa-ghi chung một tệp.

---

## Điểm cần lưu ý / Rủi ro đang mở

1. **Cờ kiểm số tiền chưa bật trong gói hải quan**: `moneyCheck: false` tại `packs/hs/index.js:26`. Luật ở lớp cửa `core/gate-decide.js:175` và não biên tập `packs/hs/editor.js:23` (`:48`) đã sẵn sàng, sẽ bật khi biểu thuế có schema chặt chẽ.
2. **Bốn tệp vượt 300 dòng**: `packs/hs/packages.js` (729 dòng), `packs/hs/render.js` (614 dòng), `core/engine.js` (341 dòng) và `packs/hs/input.js` (713 dòng) cần được chia nhỏ theo Điều VI trong các spec nghiệp vụ kế tiếp.
3. **Nghiệm thu thực địa 7 ngày**: Tiêu chí SC-002 (bot im trong phòng human) và SC-007 (mọi tin ra có `turn_id` trong audit) đã đạt 100% trong lab và chờ đo 7 ngày thực tế bằng lệnh `npm run do-sc` khi bot mở lại cho khách thật.

---

## Cách người đọc tự kiểm

```bash
# Kiểm tra nguyên tắc một cửa gửi duy nhất
grep -rn "sendText" core packs channels scripts server.js

# Kiểm tra sự tồn tại của các mô-đun an toàn cốt lõi
ls core/gate.js core/handoff.js core/intents.js core/sdt.js core/sanitizer.js scripts/audit.mjs scripts/giam-sat/sc-002.js

# Kiểm tra CLI tra cứu audit
npm run audit -- --help

# Chạy cổng kiểm tra wiki nghiêm ngặt
node scripts/kiem-wiki.mjs --nghiem
```

## Trang liên quan

- [Tiến độ](tien-do.md) — trạng thái từng việc của spec 001, có bằng chứng theo tệp và dòng.
- [Kiến trúc](kien-truc.md) — các lớp và ranh giới giữa lõi, gói, kênh.
- [Kiểm thử](kiem-thu.md) — cấu trúc các bộ test, eval và cổng kiểm máy.
- [Sự cố và bài học](su-co-bai-hoc.md) — sự cố thật đã đo và nguyên nhân.
