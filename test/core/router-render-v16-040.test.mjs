// Kiểm thử TDD Spec 040 (Vòng 16 — ZALO-R15-01.2, ZALO-R15-05.3, ZALO-R15-02.2, ZALO-R15-02.3):
// - packs/cskh/router.js: "k qua/can/thong/chuyen..." -> legal; "khong can/thong/he qua|chuyen khoan" -> legal;
//   "qua ngan hang" / "chuyen khoan ngan hang" -> null; FX complaint "sao the|qua the|(?:vay|the|sao)(?=[?!.\s]*$)" -> null
//   nhưng giữ "the(?!\s+nao)" để "... tệ hôm nay thế nào" vẫn gắn legal.
// - packs/hs/render.js: cleanHsDigits chặn ký tự điều khiển thô trước cleanSafe ('84137090\u00001' === '').
// - packs/hs/render-shtt.js: nhomNice bọc cleanSafe trước .replace(/\D/g, ''), không rút số '1' từ <script>alert(1)</script>.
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
  renderPhanLoaiDayDu,
} from '../../packs/hs/render.js';
import { renderShtt } from '../../packs/hs/render-shtt.js';
import { plain } from '../../packs/hs/style.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 040 (ZALO-R15-01.2 & ZALO-R15-05.3): router.js giữ BRANDS dòng 7, mở rộng k/không qua NH và loại trừ than phiền FX', () => {
  const raw = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8');
  const lines = raw.split('\n');
  const wcLines = (raw.match(/\n/g) || []).length;
  assert.ok(wcLines <= 218, `router.js wc -l = ${wcLines} (> 218)`);
  assert.ok(lines.length < 220, `router.js split len = ${lines.length} (>= 220)`);
  assert.match(lines[6], /^export const BRANDS =/, 'export const BRANDS = phải ở dòng 7');
  assert.ok(BRANDS.includes('3m'));

  for (const legalQ of [
    'Thanh toán tự do không cần qua ngân hàng',
    'Thanh toán tự do không thông qua ngân hàng',
    'Thanh toán tự do không hề qua ngân hàng',
    'Chuyển tiền tự do k qua ngân hàng',
    'Thanh toán tự do k cần qua ngân hàng',
    'Thanh toán tự do không chuyển khoản ngân hàng',
    'Thanh toán tự do không cần chuyển khoản ngân hàng',
    'giá tệ hôm nay thế nào',
    'tỷ giá tệ hôm nay thế nào',
    'giá tệ hôm nay thế nào?',
    'tỷ giá tệ thế nào',
  ]) {
    assert.equal(classifySpecialXnk(legalQ), 'legal', `Phải trả legal: ${legalQ}`);
    assert.equal(routeCskh({ text: legalQ }, {}), null, `routeCskh phải nhường về receptionist/KB: ${legalQ}`);
  }

  for (const safe of [
    'Thanh toán tự do qua ngân hàng',
    'Thanh toán tự do bằng chuyển khoản ngân hàng',
    'báo giá tệ hôm nay sao thế',
    'giá tệ hôm nay sao thế',
    'giá tệ hôm nay thế',
    'giá tệ hôm nay thế?',
    'giá tệ hôm nay sao',
    'giá tệ hôm nay sao!',
    'giá tệ hôm nay vậy',
    'giá tệ hôm nay quá thế',
    'tỷ giá tệ hôm nay sao thế',
    'tỷ giá tệ hôm nay thế',
    'tỷ giá tệ hôm nay sao',
    'giá rmb hôm nay sao thế',
    'giá rmb hôm nay thế',
    'giá rmb hôm nay sao',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Không được gắn legal oan: ${safe}`);
    assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited');
  }

  for (const adv of [
    `thanh toan ${'tu do '.repeat(4000)}khong can thong qua ngan hang`,
    `thanh toan ${'tu do '.repeat(4000)}bang chuyen khoan ngan hang`,
    `gia te ${'hom nay '.repeat(4000)}sao the`,
  ]) {
    const t0 = performance.now();
    classifySpecialXnk(adv, adv);
    routeCskh({ text: adv }, {});
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên router.js');
  }
});

test('Spec 040 (ZALO-R15-02.2): cleanHsDigits chặn ký tự điều khiển thô trước cleanSafe', () => {
  for (const dirty of [
    '84137090\u00001',
    '84137090\u00011',
    '84137090\u00071',
    '84137090\n1',
    '84137090\r1',
    '84137090\t1',
    '84137090\u001F1',
    '84137090\u007F1',
  ]) {
    assert.equal(cleanHsDigits(dirty), '', `cleanHsDigits phải trả '' cho ${JSON.stringify(dirty)}`);
  }
  assert.equal(cleanHsDigits('84137090'), '84137090');
  assert.equal(cleanHsDigits('8413.70.90'), '84137090');
  assert.equal(cleanHsDigits(84137090), '84137090');

  assert.equal(renderTax({ hsCode: '84137090\u00001', nameVi: 'Bơm' }), null);
  assert.equal(renderSearch({ results: [{ hsCode: '84137090\u00001', nameVi: 'Bơm' }] }), null);

  const outPol = plain(renderPolicy({
    maHs: '84137090\u00001',
    chinhSach: { policyLines: [{ text: 'Kiểm tra chuyên ngành' }] },
  }));
  assert.doesNotMatch(outPol, /841370901|8413\.70\.90\.1/);

  const outCls = plain(renderClassify({
    ok: true,
    data: { ketQua: { results: [{ hsCode: '84137090\u00001', reason: 'Bơm' }] } },
  }));
  assert.doesNotMatch(outCls, /841370901|8413\.70\.90\.1/);

  const outFull = plain(renderPhanLoaiDayDu({
    tenHang: 'Bơm nước',
    maHs: '84137090\u00001',
    phanLoai: { ok: true, data: { ketQua: { results: [{ hs: '84137090\u00001', reason: 'Bơm' }] } } },
  }));
  assert.doesNotMatch(outFull, /841370901|8413\.70\.90\.1/);
  assert.match(outFull, /✅ Mã HS đề xuất: —/);
});

test('Spec 040 (ZALO-R15-02.3): render-shtt.js < 300 dòng & nhomNice bọc cleanSafe trước khi lọc số', () => {
  const shttSrc = readFileSync(join(ROOT, 'packs/hs/render-shtt.js'), 'utf8');
  const shttWc = (shttSrc.match(/\n/g) || []).length;
  assert.ok(shttWc < 300, `render-shtt.js wc -l = ${shttWc} (>= 300)`);

  const outDo = plain(renderShtt({
    ok: true,
    data: {
      den: 'DO',
      tenNhan: 'ABC',
      nhom: ['<script>alert(1)</script>', '25'],
    },
  }));
  assert.match(outDo, /cho nhóm 25\b/);
  assert.doesNotMatch(outDo, /<script>|alert|nhóm 1\b/);

  const outOnlyDirty = plain(renderShtt({
    ok: true,
    data: {
      den: 'DO',
      tenNhan: 'ABC',
      nhom: ['<script>alert(1)</script>'],
    },
  }));
  assert.doesNotMatch(outOnlyDirty, /cho nhóm|nhóm 1\b|<script>|alert/);

  const outVang = plain(renderShtt({
    ok: true,
    data: {
      den: 'VANG',
      tenNhan: 'XYZ',
      niceClasses: ['[van-phong] 99', '/Users/oz/secret.js:1', '0912345678', '9'],
    },
  }));
  assert.match(outVang, /\(nhóm 9\)/);
  assert.doesNotMatch(outVang, /van-phong|secret\.js|0912345678|99|\b1\b/);
});
