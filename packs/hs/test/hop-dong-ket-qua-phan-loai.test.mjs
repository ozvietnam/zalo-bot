// packs/hs/test/hop-dong-ket-qua-phan-loai.test.mjs — hợp đồng một nguồn /api/classify → Cổng → Zalo.
// Mẫu chép NGUYÊN từ hs-code-api `docs/hop-dong/mau/ket-qua-phan-loai.json` (commit f6e0ccef0,
// hs-code-api#2736): 12 mẫu thật từ `classify_cache` máy thật + 2 mẫu sinh bằng mã backend + 1 mẫu 503.
// Bảng nghĩa: hs-code-api `docs/hop-dong/ket-qua-phan-loai.md`. Đổi hợp đồng: sửa mẫu bên hs-code-api
// trước, chép sang đây, rồi sửa bot cho test này xanh.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderClassify, renderPhanLoaiDayDu } from '../render.js';
import { renderPhanLoaiGiongQuyen } from '../giong-quyen.js';
import { pickHs } from '../packages.js';
import { plain } from '../style.js';
import { docMucChot } from '../muc-chot.js';

const bo = JSON.parse(readFileSync(new URL('./fixtures/hop-dong/ket-qua-phan-loai.json', import.meta.url), 'utf8'));
const quaCong = bo.mau.filter((m) => m.kyVong.cong);

/** Phong bì Cổng `ket_qua_phan_loai`; `coTruongChot` = Cổng đã có ozplugin#727 (daChot/trangThaiPhanLoai). */
const bocCong = (m, coTruongChot) => ({
  ok: true,
  data: {
    trangThai: m.kyVong.cong.trangThaiCu,
    ...(coTruongChot ? { daChot: m.kyVong.daChot, trangThaiPhanLoai: m.kyVong.cong.trangThaiPhanLoai, trangThaiBackend: m.phanHoi.status } : {}),
    ketQua: m.phanHoi,
  },
});

function voiCo(gt, fn) {
  const cu = process.env.HS_NHAN_MUC_CHOT;
  if (gt == null) delete process.env.HS_NHAN_MUC_CHOT; else process.env.HS_NHAN_MUC_CHOT = gt;
  try { return fn(); } finally { if (cu === undefined) delete process.env.HS_NHAN_MUC_CHOT; else process.env.HS_NHAN_MUC_CHOT = cu; }
}

test('hợp đồng: đủ năm status backend + mẫu RETRY', () => {
  assert.deepEqual([...new Set(quaCong.map((m) => m.phanHoi.status))].sort(), ['NEEDS_EXPERT', 'NEED_FACTS', 'NO_CANDIDATES', 'RESOLVED_BY_TABLE', 'REVIEW']);
  assert.ok(quaCong.some((m) => m.kyVong.goiLai));
});

for (const m of quaCong) {
  for (const coTruongChot of [false, true]) {
    describe(`${m.ten} (${coTruongChot ? 'Cổng có daChot' : 'Cổng cũ'})`, () => {
      const r = bocCong(m, coTruongChot);
      const k = m.kyVong;

      test('docMucChot đúng hợp đồng', () => {
        const muc = docMucChot(r);
        assert.equal(muc.daChot, k.daChot);
        assert.equal(muc.muc, k.goiLai ? 'THU_LAI' : k.cong.trangThaiPhanLoai);
      });

      test('pickHs: có mã ứng viên mà không hỏi dữ kiện thì vẫn cho khách thấy mã; gọi lại thì không có mã', () => {
        const ma = pickHs(r);
        if (k.goiLai || !k.coMaUngVien || k.hoiKhach) assert.equal(ma, null);
        else assert.match(String(ma), /^\d{8}$/);
      });

      test('bật HS_NHAN_MUC_CHOT: mã chưa chốt không mang ✅; gọi lại thì bảo gõ lại', () => voiCo('1', () => {
        const t = plain(renderClassify(r, { title: 'Kết quả' }));
        if (!k.daChot) assert.ok(!t.includes('✅'), t);
        if (k.goiLai) assert.match(t, /gõ lại/);
      }));

      if (k.coMaUngVien && !k.hoiKhach) {
        test('bật HS_NHAN_MUC_CHOT: form đầy đủ + giọng Quyên nói đúng mức chốt', () => voiCo('1', () => {
          const maHs = pickHs(r);
          const full = plain(renderPhanLoaiDayDu({ tenHang: 'hàng mẫu', maHs, phanLoai: r }));
          const ngan = plain(renderPhanLoaiGiongQuyen({ tenHang: 'hàng mẫu', maHs, phanLoai: r }));
          if (k.daChot) {
            assert.ok(full.includes('✅ Mã HS đề xuất'), full);
          } else {
            assert.ok(!full.includes('✅ Mã HS đề xuất'), full);
            assert.match(full, /CHƯA CHỐT|ỨNG VIÊN/);
            assert.match(ngan, /CHƯA CHỐT|ỨNG VIÊN/);
          }
        }));

        test('cờ tắt (mặc định): giữ nguyên chữ cũ', () => voiCo(null, () => {
          const full = plain(renderPhanLoaiDayDu({ tenHang: 'hàng mẫu', maHs: pickHs(r), phanLoai: r }));
          assert.ok(full.includes('✅ Mã HS đề xuất'), full);
        }));
      }
    });
  }
}
