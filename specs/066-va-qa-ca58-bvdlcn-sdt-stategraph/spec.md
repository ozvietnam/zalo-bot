# Spec 066: Vá 2 P1 + 2 P2 + 2 P3 theo báo cáo QA Ca 58

- **Nhánh:** `066-va-qa-ca58-bvdlcn-sdt-stategraph`
- **Báo cáo nguồn:** `oz/oz-kiem-dinh` (`ozvietnam/oz-kiem-dinh @ f9e0044`)

## Yêu cầu bắt buộc
1. **`[ZALO-065-P1-01]` Xoá triệt để BVDLCN:**
   - `/xoa-du-lieu` trong `core/handoff-hoso.js` phải xoá `messages`, `customers`, `sessions` (`convId`, `graph:*`, `ailive:*`), phát tín hiệu `store.emitErase(convId)` để xoá `longTermMemory` (kể cả phần chia sẻ theo `khachId`), `identityStitch`, `attributionStore` và bộ nhớ RAM phòng khách (`khachRoomState`, `triageByConv`).
   - `hasNewerErase` trong `core/long-term-memory.js` không được giới hạn ở 20 dòng audit gần nhất trong nhóm (`store.audit.lastEraseAt(convId)` truy vấn trực tiếp theo `type = 'erase' AND conv_id = ?`).
   - `createKhachOutboxWebhookHandler` trong `core/khach-api-adapter.js` khi nhận `XOA_DU_LIEU_BVDLCN` phải xoá toàn bộ `conv_id` liên kết chung `khachId`, xoá `customer_long_memory`, `sessions` (`graph:*`, `ailive:*`), gọi `onErase` & `store.emitErase`; và `core/webhook.js` phải nối đủ `identityStitch`, `attributionStore`, `longTermMemory`.
2. **`[ZALO-065-P1-02]` Chống chiếm tài khoản & rò trí nhớ 2 năm qua SĐT chưa xác thực:**
   - Mặc định mọi kênh công cộng (`web-chat`, `zalo-bot`, `messenger`, `zalo-oa`, `unknown`) có `verified = false` trừ khi truyền `phoneVerified: true` hoặc gọi `verifyPhone(...)` / nhận `daXacThuc === true` từ `oz-khach-api`.
   - Chỉ kênh nội bộ nhân viên `zalo_personal` / `zalo-personal` mới tự tin cậy nếu `phoneVerified !== false`.
3. **`[ZALO-065-P2-01]` Thoát `hs_lookup` cho câu lịch sự ngắn & lọc `"RMB"`/`"CNY"`/`"NDT"` trong chuỗi gửi `oz-khach-api`:**
   - Câu ngắn <= 4 từ như `"để anh xem lại"`, `"chờ anh chút"`, `"đợi xíu"`, `"thank you"`, `"nghĩ lại đã"` không giữ khách kẹt ở `hs_lookup`.
   - `loaiTruongCamErp` & `maskText`/`lamSachChuoiKhach` lọc sạch cả khoá mở rộng lẫn chuỗi tiền tệ RMB/CNY/NDT/nhân dân tệ/¥ trong `tinNhan`, `tomTatCuoc`, `matHangQuanTam` để không vấp `HTTP 400 TRUONG_ERP_BI_CAM`.
4. **`[ZALO-064-P2-02]` `OZ StateGraph` trả đủ MFN + C/O Form E + VAT khi hỏi tiếp về thuế:**
   - Hỏi `"Thuế MFN nhập khẩu ưu đãi là bao nhiêu?"` hoặc `"Thuế VAT hàng này bao nhiêu phần trăm?"` phải trả đúng thuế MFN và VAT cùng C/O Form E (nếu có).
5. **`[ZALO-065-P3-01/02]` Dọn sạch P3 & đồng bộ wiki:**
   - Bỏ `"Có thể: "` thành `"Có thể "` trong `packs/hs/giong-quyen.js`, bỏ dấu `..` trong `core/ai-live-v2-helper.js`, bỏ `void connectStream()` trong `public/webchat/widget.js`, đồng bộ `docs/wiki/{an-toan,du-lieu,nao-ai,tien-do,log}.md`.
