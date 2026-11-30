# Sứ mệnh 4 repo — đọc trước khi làm, kẻo nhầm việc

> Sếp Thắng nhắc lại ngày **30/11/2026**. Ghi nguyên ý để người và agent không lẫn việc repo nào.
> Bản này được chép giống nhau sang cả bốn repo; bản đầu tiên soạn trong `clipvui`
> (`docs/su-menh-4-repo.md` + ADR-0005 ở đó). Sửa thì sửa cả bốn.

## 1. `content-factory` — quản trị thông tin & tri thức

**Nơi thu thập, ghi chép, phân loại.** Nguồn thu thập **rộng**, rồi **chắt lọc kỹ lưỡng**, **phân loại rõ ràng**. Gồm:

- sự thật, sự kiện
- câu chuyện, kinh nghiệm — **khai đúng, khai sai**
- bài học, tri thức nghiệp vụ
- thông tin công ty OZ Việt Nam
- báo giá các loại

Nhà: **Gitea nội bộ `oz/content-factory`** (có mirror riêng tư trên GitHub).

**Không phải việc của nó:** dựng video · trả lời khách · livestream.

## 2. `clipvui` — video sitcom văn phòng

**Video sitcom, tiểu phẩm ngắn trong văn phòng.**
Sau có thể thêm: **video kể chuyện một diễn viên — Quyên** (vai này **trước kia là Ngân**).

Nhà: **GitHub `ozvietnam/clipvui`**.

**Không phải việc của nó:** làm kho tri thức · trả lời khách · livestream.

## 3. `zalo-bot` — tư vấn & hỏi đáp qua bot *(repo này)*

Biến việc **tư vấn, hỏi đáp** thành bot chat trực tiếp: **tra mã HS code · tư vấn lịch tàu · báo giá**.
Chạy **từ trang chủ cho tới Zalo và các nền tảng khác**. Nhắn tin, gửi hình, **xử lý cả số liệu dạng bảng**, **trả lời thoại**, **gọi điện trả lời online**.

**Không phải việc của nó:** làm video · livestream hình Quyên.

## 4. `ai-live` — Quyên online, tương tác thật

Đưa **hình ảnh Quyên online**: **trong giờ làm việc**, và **ngoài giờ** thì tương tác **realtime** để khán giả đặt câu hỏi và được trả lời. Qua **TikTok livestream, Facebook, YouTube Live — đa kênh**.

**Không phải việc của nó:** làm kho tri thức · dựng video dựng sẵn · bot chat.

---

## Quan hệ giữa chúng

```
                     content-factory
              (kho tri thức dùng chung — một chiều)
                   /        |         \
              clipvui    zalo-bot    ai-live
            (video)    (bot chat)   (live)
```

Ba repo dưới **đọc** từ xưởng. Không repo nào đẩy ngược nội dung về xưởng.
Không repo nào quyết hạ tầng hay nội dung cho repo khác — nêu thì được, quyết thì không.

## Hai điều chốt kèm (30/11/2026)

1. **Vai kể chuyện chuyển từ Ngân sang Quyên.** Ngân trước là nhân vật kể chuyện của xưởng; **nay Quyên đảm nhiệm video kể chuyện dài**.
2. **Dàn diễn viên văn phòng của `clipvui` để nguyên như đang có.** Lúc nào cần sửa thì **clipvui tự sửa**. Lệnh đổi tên khách bên content-factory (#44) và lệnh đổi nhân vật kế toán hư cấu bên ai-live (#47) **không áp** cho clipvui.

## Hệ quả cho người làm `zalo-bot`

Repo này là **bên đọc** của `content-factory`.

- Cần tri thức nghiệp vụ thì **đọc từ xưởng**, đừng dựng kho tri thức riêng song song — trùng việc và lệch số.
- Lấy **nghiệp vụ**, **không lấy tên nhân vật** của xưởng: dàn xưởng là khách kênh XNK, không phải dàn của repo này.
- Làm video là việc `clipvui`; livestream hình Quyên là việc `ai-live`.
