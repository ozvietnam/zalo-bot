# Spec 048 — Nối `oz-khach-api`, Vá Rơi Nguồn Fanpage/Webchat (`Issue #23`) & Phân Luồng 4 Làn

- **Nguồn đặt hàng:** `oz/oz-khach-api` (`01a249c6`), `oz/mac-qt` (`01a249dd`), `oz/oz-tech-radar` (`01a249e2`, `oz-deep-research PR #24`).
- **Mục tiêu:**
  1. Bắt 100% nguồn truy nguyên đa kênh trên `channels/messenger.js` (`postback`, `referral`, `ads_context_data`, `ctwa_clid`, `msg.reply_to`), `core/webchat-gateway.js` (`utm_*`, `gclid`, `fbclid`, `ttclid`, `referrer`, `landingUrl`, `public/webchat/widget.js`) và `core/attribution-store.js` (`FIRST_TOUCH` bất biến, `LAST_TOUCH`, cạnh giới thiệu), giữ bất biến `0` thư viện ngoài.
  2. Nối đầu nối `0-dependency` tới `oz-khach-api` (`/api/v1/khach/ngu-canh`, `/snapshot`, `/cap-nhat-luot` kèm khóa `409 PHIEN_BAN_CU_HUMAN`, `/xac-thuc-dinh-danh`, `/truy-nguyen-nguon`/`/su-kien`, webhook `XOA_DU_LIEU_BVDLCN` chữ ký `X-OZ-Chu-Ky`). Mặc định TẮT khi thiếu env cấu hình.
  3. Lắp bộ phân luồng Tầng 0 `< 5 ms` (`0 LLM`) 4 làn (`VIP_CHOT_NONG`, `TIEM_NANG_HOI_GAN`, `TU_PHUC_VU_NUOI_DUONG`, `SPAM_DO_GIA`) + `AgentBriefingCard <= 800 token` chống `Context Rot` & hỏi lặp.
