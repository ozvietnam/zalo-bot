// Kiểm thử TDD Spec 039 (Vòng 15 — ZALO-R14-05.3 & ZALO-R14-02.1..3):
// - packs/cskh/router.js: mixed-diacritic "đặt làm dây dai 3m", "ko qua ngan hang" -> legal,
//   "chuyen khoan ngan hang" -> null, FX "sao vay|qua vay" -> null, OEM/OWN logo "phong cach|toi gian" -> null.
// - packs/hs/render.js & packs/hs/giong-quyen.js: export cleanHsDigits, chặn '84137090<b>1</b>' / '84137090 1'
//   ở mọi nhánh render + giong-quyen; renderGeneric lọc key bằng cleanSafe(label(k)).
// - packs/hs/render-shtt.js: bọc cleanSafe cho tenNhan, chuNhan, tenDs, sources/nguonDuLieu, dataAsOf/mocDuLieu, nhacNhanChung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BRANDS, classifySpecialXnk, routeCskh } from '../../packs/cskh/router.js';
import {
  cleanHsDigits,
  renderTax,
  renderPolicy,
  renderSearch,
  renderClassify,
  renderResult,
  renderPhanLoaiDayDu,
  renderGeneric,
} from '../../packs/hs/render.js';
import { renderPhanLoaiGiongQuyen, MENU_SO_GIONG_QUYEN } from '../../packs/hs/giong-quyen.js';
import { renderShtt, nhacNhanChung } from '../../packs/hs/render-shtt.js';
import { plain } from '../../packs/hs/style.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 039 (ZALO-R14-05.3): router.js giữ BRANDS dòng 7, chặn dây dai/đai, ko qua NH, ngoại lệ CK NH, FX sao vậy, logo phong cách tối giản', () => {
  const raw = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8');
  const lines = raw.split('\n');
  const wcLines = (raw.match(/\n/g) || []).length;
  assert.ok(wcLines <= 218, `router.js wc -l = ${wcLines} (> 218)`);
  assert.ok(lines.length < 220, `router.js split len = ${lines.length} (>= 220)`);
  assert.match(lines[6], /^export const BRANDS =/, 'export const BRANDS = phải ở dòng 7');
  assert.ok(BRANDS.includes('3m'));

  for (const blocked of [
    'đặt làm dây dai 3m',
    'dat lam day dai 3m',
    'đặt làm dây đai 3m',
    'dat làm day dai 3m',
    'Đặt làm áo thun in logo phong cách Nike cho shop',
  ]) {
    assert.equal(classifySpecialXnk(blocked), 'shtt-prohibited', `Phải chặn SHTT: ${blocked}`);
    assert.equal(routeCskh({ text: blocked }, {})?.intent, 'shtt-prohibited');
  }

  for (const legalQ of [
    'Chuyển tiền tự do ko qua ngân hàng',
    'Thanh toán tự do ko qua tài khoản ngân hàng',
    '1 tệ giá bao nhiêu',
    'tỷ giá tệ hôm nay bao nhiêu',
  ]) {
    assert.equal(classifySpecialXnk(legalQ), 'legal', `Phải trả legal: ${legalQ}`);
    assert.equal(routeCskh({ text: legalQ }, {}), null);
  }

  for (const safe of [
    'Đặt làm dây dài 3m',
    'Thanh toán tự do bằng chuyển khoản ngân hàng',
    'Thanh toán tự do chuyển khoản ngân hàng',
    'báo giá tệ hôm nay sao vậy',
    'giá tệ hôm nay sao vậy',
    'giá tệ hôm nay quá vậy',
    'tỷ giá tệ hôm nay sao vậy',
    'Đặt làm áo thun in logo phong cách tối giản cho shop',
    'Đặt làm áo thun in logo phong cách cho shop',
    'Đặt làm áo thun in logo tối giản cho xưởng',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Không được chặn/ép legal oan: ${safe}`);
    assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited');
  }

  for (const adv of [
    `dat lam day dai ${'dai '.repeat(4000)}3m`,
    `thanh toan ${'tu do '.repeat(4000)}bang chuyen khoan ngan hang`,
    `gia te ${'hom nay '.repeat(4000)}sao vay`,
    `dat lam ao thun in logo ${'phong cach '.repeat(4000)}toi gian cho shop`,
  ]) {
    const t0 = performance.now();
    classifySpecialXnk(adv, adv);
    routeCskh({ text: adv }, {});
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên router.js');
  }
});

test('Spec 039 (ZALO-R14-02.1): cleanHsDigits chặn "84137090<b>1</b>" và "84137090 1" trên mọi render & giong-quyen', () => {
  assert.equal(cleanHsDigits(null), '');
  assert.equal(cleanHsDigits(undefined), '');
  assert.equal(cleanHsDigits('84137090'), '84137090');
  assert.equal(cleanHsDigits('8413.70.90'), '84137090');
  assert.equal(cleanHsDigits('8413-70-90'), '84137090');
  assert.equal(cleanHsDigits('8413 70 90'), '84137090');
  assert.equal(cleanHsDigits('84137090<b>1</b>'), '');
  assert.equal(cleanHsDigits('84137090 1'), '');
  assert.equal(cleanHsDigits('0912345678'), '');
  assert.equal(cleanHsDigits('/Users/oz/secret.js:1'), '');

  const outGq = plain(renderPhanLoaiGiongQuyen({
    tenHang: 'bơm nước',
    maHs: '84137090<b>1</b>',
    phanLoai: { ok: true, data: { ketQua: { results: [{ hsCode: '84137090', nameVi: 'Bơm chất lỏng' }] } } },
  }));
  assert.doesNotMatch(outGq, /841370901|8413\.70\.90\.1|<b>/);
  assert.match(outGq.split('\n')[0], /—/);

  const outRes = plain(renderResult({
    ok: true,
    data: {
      maHs: '84137090<b>1</b>',
      items: [{ hsCode: '84137090<b>1</b>', nameVi: 'Bơm nước' }],
    },
  }));
  assert.doesNotMatch(outRes, /841370901|8413\.70\.90\.1|<b>/);

  assert.equal(renderTax({ hsCode: '84137090<b>1</b>', nameVi: 'Bơm' }), null);
  assert.equal(renderSearch({ results: [{ hsCode: '84137090<b>1</b>', nameVi: 'Bơm' }] }), null);

  const outPol = plain(renderPolicy({
    maHs: '84137090<b>1</b>',
    chinhSach: { policyLines: [{ text: 'Kiểm tra chuyên ngành' }] },
  }));
  assert.doesNotMatch(outPol, /841370901|8413\.70\.90\.1|<b>/);

  const outCls = plain(renderClassify({
    ok: true,
    data: { ketQua: { results: [{ hsCode: '84137090<b>1</b>', reason: 'Bơm' }] } },
  }));
  assert.doesNotMatch(outCls, /841370901|8413\.70\.90\.1|<b>/);

  const outFull = plain(renderPhanLoaiDayDu({
    tenHang: 'Bơm nước',
    maHs: '84137090<b>1</b>',
    phanLoai: { ok: true, data: { ketQua: { results: [{ hs: '84137090<b>1</b>', reason: 'Bơm' }] } } },
  }));
  assert.doesNotMatch(outFull, /841370901|8413\.70\.90\.1|<b>/);
  assert.match(outFull, /✅ Mã HS đề xuất: —/);

  const gqSrc = readFileSync(join(ROOT, 'packs/hs/giong-quyen.js'), 'utf8');
  const gqLines = gqSrc.split('\n');
  const gqWc = (gqSrc.match(/\n/g) || []).length;
  assert.ok(gqWc <= 151, `giong-quyen.js wc -l = ${gqWc} (> 151)`);
  assert.match(gqLines[16], /^export const MENU_SO_GIONG_QUYEN =/);
  const menuIdx = gqLines.findIndex((l) => l.includes('MENU_SO_0_3'));
  assert.ok(menuIdx >= 0 && menuIdx + 1 <= 118, `MENU_SO_0_3 ở dòng ${menuIdx + 1} (> 118)`);
  assert.ok(MENU_SO_GIONG_QUYEN.length > 0);
});

test('Spec 039 (ZALO-R14-02.2): renderGeneric lọc sạch khóa object chứa [van-phong], <script>, đường dẫn', () => {
  const out = plain(renderResult({
    ok: true,
    data: { '[van-phong] <script>1</script> /Users/oz/a.js:1': 'ok' },
  }));
  assert.doesNotMatch(out, /\[van-phong\]|<script>|\/Users\/oz|\b1\b/);
  assert.match(out, /\(không có dữ liệu\)/);

  const nested = renderGeneric({
    '[van-phong]': ['a'],
    '<script>alert(1)</script>': { a: '1' },
    '/Users/oz/a.js:1': 'ok',
    tenHang: 'Bơm nước',
  }).join('\n');
  assert.doesNotMatch(nested, /van-phong|<script>|\/Users\/oz/);
  assert.match(nested, /Tên hàng: Bơm nước/);
});

test('Spec 039 (ZALO-R14-02.3): render-shtt.js < 300 dòng & lọc sạch <script>, [van-phong], đường dẫn, SĐT ở DO + chiTiet', () => {
  const shttSrc = readFileSync(join(ROOT, 'packs/hs/render-shtt.js'), 'utf8');
  const shttWc = (shttSrc.match(/\n/g) || []).length;
  assert.ok(shttWc < 300, `render-shtt.js wc -l = ${shttWc} (>= 300)`);

  for (const dirty of [
    '<script>alert(1)</script>',
    '[van-phong]',
    '/Users/oz/secret.js:1',
    '0912345678',
  ]) {
    const out = plain(renderShtt({
      ok: true,
      data: {
        den: 'DO',
        tenNhan: dirty,
        chuNhan: dirty,
        ketQua: [{ ten: dirty, den: 'DO' }],
        sources: [dirty],
        nguonDuLieu: [dirty],
        dataAsOf: dirty,
        mocDuLieu: dirty,
      },
    }, { tenNhan: dirty, chiTiet: true }));

    assert.doesNotMatch(out, /<script>|alert\(1\)|\[van-phong\]|\/Users\/oz|secret\.js|0912345678/,
      `renderShtt rò chuỗi bẩn (${dirty}): ${out}`);
    assert.match(out, /🔴/);
  }

  const cleanNhac = nhacNhanChung('<script>alert(1)</script> [van-phong]');
  assert.doesNotMatch(cleanNhac, /<script>|alert|van-phong/);
});
