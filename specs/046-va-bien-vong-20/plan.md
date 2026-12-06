# Kế hoạch Triển khai Spec 046 (`046-va-bien-vong-20`)

- Thực hiện bằng `4` luồng song song không chồng tệp trên worktree `046-va-bien-vong-20` từ `main @ 2544787`:
  - **Ong 1 (`ZALO-R19-02`):** `core/quyen-tool-policy.js` (`229` dòng), `core/text.js` (`109` dòng), `packs/cskh/router.js` (`218` dòng), `test/core/grounding-v20-046.test.mjs`.
  - **Ong 2 (`ZALO-R19-03` & `ZALO-R19-05` #1–2):** `core/receptionist-brain.js` (`259` dòng), `core/quyen-agent-loop.js` (`269` dòng), `packs/cskh/neural-hook.js` (`115` dòng), `services/webchat-demo/neural-wiring.js` (`199` dòng, nối `tenantId`), `test/core/brain-loop-v20-046.test.mjs`, cùng cập nhật `tenantId: 'oz-test'` ở `21` tệp kiểm thử cũ gọi `loop.run(...)` (`60` lời gọi, `0` đổi assertion).
  - **Ong 3 (`ZALO-R19-01` & `ZALO-R19-04`):** `core/redact.js` (`195` dòng), `core/sdt.js` (`240` dòng), `core/customers.js` (`263` dòng), `test/core/security-redact-v20-046.test.mjs`.
  - **Ong 4 (`ZALO-R19-05` #3–11):** `core/cache-singleflight.js` (`284` dòng), `core/export-tenant-adapter.js` (`94` dòng), `core/mcp.js` (`248` dòng), `test/core/ord02-edge-v20-046.test.mjs`.
- Đồng bộ `9` điểm trôi dòng `ZALO-R19-DOCS` trong `docs/wiki/{an-toan,tien-do,log}.md`, `docs/ROADMAP.md`, `specs/045-cortex-nao-phai/tasks.md` (`[x] T4505`) và `specs/046-va-bien-vong-20/*`.
- Chạy `kiem-wiki.mjs --nghiem`, `npm test`, `npm run eval`, `qa-that.mjs --mock`; mở PR `#354`, qua kiểm toán độc lập `oz-pr-auditor` + GitHub CI, gộp `main`, triển khai `livesite-letan-web`, chạy `probe-v19-live.mjs`, `probe-cortex-live.mjs`, `probe-v20-live.mjs`, `nghiem-thu-cong-that.mjs`, và gửi báo cáo `measured` cho `oz/oz-kiem-dinh`.
