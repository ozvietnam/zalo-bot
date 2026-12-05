# Kế hoạch kỹ thuật Spec 036 (`036-va-bien-vong-13`)

## Cấu trúc thay đổi (0 dependency mới, không tạo tệp ngoài danh sách)
- `core/quyen-tool-policy.js` (`<= 229` dòng): `qTokens` (`rmb_te`/`gia_rmb`), `OFF_TOPIC_RULES` (`[tri-gia-hq-lcl]`, `[ktcl-tien-hau-kiem]`, `[vat-giam-8-2026]`), `ANCHOR_Q_TOK`, `INTERNAL_TERMS_RE`, `stripAngleAndCtrl`/`stripTags` O(N), `HS_BODY`, `0912***8543` theo ngữ cảnh HS vs SĐT, `PCT_STRIP_RE` (`10 * 20` & `1/7` vs `Tỉ lệ 03/04`).
- `core/text.js` (`<= 109` dòng): bổ sung `DENIER_VOCAB` (`vali`, `túi`, `vỏ ghế`, `áo khoác`, `tạp dề`).
- `core/receptionist-brain.js` (`<= 259` dòng): đồng bộ `normKb`/`KB_STOP`/`ANCHOR_KB_TOK`/`minHit = 2`, mở rộng `OFFICE_ASK_RE`, `PURE_SPEC_BLOCK_RE` + `isSpecPolicy` (`!FREIGHT_TOPIC_RE`), và vá 8 biến thể `normExfil`/`EXFIL_PROMPT_RE`.
- `core/quyen-agent-loop.js` (`<= 269` dòng): nâng `collectArgHs` với `HS_GRP_RE`, mảng/object phẳng có nhóm 2 chữ số, và trích 2 chữ số theo khóa mã/chương trên phần dư `rest`.
- `packs/cskh/router.js` (`<= 218` dòng): giữ PPE 3M trước `RE_LEN_3M`, thêm `hang gia`, `"1 tệ giá bao nhiêu"`, bỏ FP `in logo custom/full/tinh tế` & `Thanh toán tự do qua ngân hàng`.
- `packs/hs/render.js` & `packs/hs/giong-quyen.js` (`<= 151` dòng, giữ ghim dòng `16–17` & `116`): xuất và áp `cleanSafe` toàn phần mọi hàm dựng tin, đổi dòng 1 `giong-quyen.js` khi bật `HS_NHAN_MUC_CHOT=1` & `!daChot`.
- `core/redact.js` (`<= 199` dòng) & `core/sdt.js` (`<= 244` dòng): đồng bộ `COOKIE_HEADER_RE`, `SECRET_KV_RE`, `URL_SPLIT_RE`, `INTERNAL_URL_PATH_RE`, `PATH`; thu hẹp `11` chữ số ở `core/sdt.js:122,129` về `^0[12]` / `^84[012]`.
- `services/webchat-demo/server.js`: thêm `version` tùy chọn trong `GET /health`.
- 4 bộ kiểm thử TDD mới: `test/core/{grounding,brain-loop,router-render,security-redact}-v13-036.test.mjs`, cập nhật `test/core/security-redact-v12-035.test.mjs:117-118`, đồng bộ `specs/035`, `specs/036`, `docs/ROADMAP.md`, `docs/wiki/{tien-do,an-toan,log}.md`.
