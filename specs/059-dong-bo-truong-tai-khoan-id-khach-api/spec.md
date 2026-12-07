# Đặc tả Spec 059: Đồng bộ tên trường `taiKhoanId` cho `POST /api/v1/khach/xac-thuc-dinh-danh` (`oz-khach-api` `PR #11`)

- **Nhánh:** `059-dong-bo-truong-tai-khoan-id-khach-api` (từ `main @ 2207ae6`)
- **Mục tiêu:** Theo hợp đồng `oz-khach-api/docs/HOP-DONG-NOI-6-MAT-TRAN.md` (`main @ e0bc50b`), endpoint `POST /api/v1/khach/xac-thuc-dinh-danh` chuẩn hóa nhận trường **`taiKhoanId`** (Zod schema strip bỏ `taiKhoanCongId`). Sửa `core/khach-api-adapter.js:174,177` để gửi đúng `taiKhoanId` (hỗ trợ ngược `taiKhoanId ?? taiKhoanCongId` cho caller cũ nhưng không gửi `taiKhoanCongId` ra mạng).
