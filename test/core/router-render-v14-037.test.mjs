// Kiểm thử TDD Spec 037 (Vòng 14 — ZALO-R13-02 & ZALO-R13-05):
// - packs/hs/render.js: import hasInternalTerms + stripAngleAndCtrl từ core/quyen-tool-policy.js,
//   cleanSafe/isSafeText/businessText, khóa chiPhi.diem, nhanXuatXu, renderPhanLoaiDayDu (maSach + maCua).
// - packs/hs/giong-quyen.js: khóa maHs trong renderPhanLoaiGiongQuyen, giữ vị trí MENU_SO_GIONG_QUYEN & MENU_SO_0_3.
// - packs/cskh/router.js: bắt "dat lam day dai 3m" không dấu (giữ "Đặt làm dây dài 3m"), gỡ dương tính giả
//   "hàng giá bán lẻ" / "đồ giả mây" / "logo trẻ trung ...", đồng bộ "không qua ngân hàng" & "1 tệ đổi được bao nhiêu".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { classifySpecialXnk, routeCskh } from '../../packs/cskh/router.js';
import {
  cleanSafe,
  businessText,
  nhanXuatXu,
  renderError,
  renderClassify,
  renderResult,
  renderPhanLoaiDayDu,
  LOI_CONG,
} from '../../packs/hs/render.js';
import { renderPhanLoaiGiongQuyen, MENU_SO_GIONG_QUYEN } from '../../packs/hs/giong-quyen.js';
import { plain } from '../../packs/hs/style.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

function withEnv(key, val, fn) {
  const prev = process.env[key];
  if (val == null) delete process.env[key];
  else process.env[key] = val;
  try {
    return fn();
  } finally {
    if (prev === undefined) delete process.env[key];
    else process.env[key] = prev;
  }
}

test('Spec 037 (ZALO-R13-02): cleanSafe, businessText & renderError/renderClassify chặn [van-phong], <script>, SĐT', () => {
  assert.equal(cleanSafe('[van-phong]'), '');
  assert.equal(cleanSafe('<script>alert(1)</script>'), '');
  assert.equal(cleanSafe('[QCVN-101]'), '[QCVN-101]');

  assert.equal(businessText('⚠️ ERR 0912345678'), '⚠️ ERR ***');
  assert.equal(businessText('[van-phong]'), null);
  assert.equal(businessText('<script>alert(1)</script>'), null);

  const errPhone = plain(renderError({ ok: false, thongBao: '⚠️ ERR 0912345678' }));
  assert.doesNotMatch(errPhone, /0912345678/);
  assert.match(errPhone, /\*\*\*/);

  for (const dirty of ['[van-phong]', '<script>alert(1)</script>']) {
    const errDirty = plain(renderError({ ok: false, thongBao: dirty }));
    assert.equal(errDirty, `⚠️ ${LOI_CONG}`);
  }

  const clsLoiPhone = plain(renderClassify({ ok: true, data: { trangThai: 'LOI', thongBao: '⚠️ ERR 0912345678' } }));
  assert.doesNotMatch(clsLoiPhone, /0912345678/);
  assert.match(clsLoiPhone, /\*\*\*/);

  const clsLoiTag = plain(renderClassify({ ok: true, data: { trangThai: 'LOI', thongBao: '[van-phong]' } }));
  assert.doesNotMatch(clsLoiTag, /van-phong/);
  assert.match(clsLoiTag, /Phân loại thất bại/);

  const clsEmptyScript = plain(renderClassify({ ok: true, data: { ketQua: {}, thongBao: '<script>alert(1)</script>' } }));
  assert.doesNotMatch(clsEmptyScript, /script|alert/);
  assert.match(clsEmptyScript, /Chưa có kết quả rõ ràng/);
});

test('Spec 037 (ZALO-R13-02): renderResult chiPhi.diem & nhanXuatXu chặn injection đường dẫn / thẻ / SĐT', () => {
  for (const badDiem of [
    '5 /Users/oz/secret.js:1 [van-phong] <script>alert(1)</script>',
    '0912345678',
    '10000',
    '0',
    '-3',
    '<script>5</script>',
  ]) {
    const out = plain(renderResult({ ok: true, data: { tenHang: 'Bơm' }, chiPhi: { diem: badDiem } }));
    assert.doesNotMatch(out, /Trừ .* điểm tài khoản OZ/, `Không được in chiPhi.diem bẩn: ${badDiem}`);
    assert.doesNotMatch(out, /\/Users\/oz|van-phong|<script>|0912345678/);
  }

  const goodOut = plain(renderResult({ ok: true, data: { tenHang: 'Bơm' }, chiPhi: { diem: '5' } }));
  assert.match(goodOut, /Trừ 5 điểm tài khoản OZ/);

  assert.equal(nhanXuatXu('/USERS/OZ/SECRET.JS:1'), '');
  assert.equal(nhanXuatXu('<script>CN</script>'), '');
  assert.equal(nhanXuatXu('CN<script>alert(1)</script>'), 'xuất xứ CN');
  assert.equal(nhanXuatXu('<script>alert(1)</script>'), '');
  assert.equal(nhanXuatXu('US[van-phong]'), '');
  assert.equal(nhanXuatXu('CN'), 'xuất xứ CN');
  assert.match(nhanXuatXu('CN', true), /Trung Quốc/);
});

test('Spec 037 (ZALO-R13-02): renderPhanLoaiDayDu làm sạch maHs, maCua & xuatXu', () => {
  const dirtyOut = plain(renderPhanLoaiDayDu({
    tenHang: 'Bơm nước',
    maHs: '0912345678',
    xuatXu: '/USERS/OZ/SECRET.JS:1',
    thue: { ok: true, data: { hsCode: '84137090', taxNkPreferential: '5', taxVat: '10' } },
    phanLoai: {
      ok: true,
      data: {
        ketQua: {
          results: [
            { hs: '0912345678', reason: 'SĐT giả dạng mã' },
            { hs: '/Users/oz/secret.js:1', reason: 'Đường dẫn lộ' },
            { hs: '84137090<script>alert(1)</script>', reason: 'Bơm ly tâm' },
          ],
        },
      },
    },
  }));
  assert.doesNotMatch(dirtyOut, /0912345678|\/USERS\/OZ|\/Users\/oz|SECRET\.JS|<script>|841370901|\(\)/);
  assert.match(dirtyOut, /✅ Mã HS đề xuất: —/);
  assert.match(dirtyOut, /8413\.70\.90/);

  withEnv('HS_NHAN_MUC_CHOT', '1', () => {
    const chuaChotOut = plain(renderPhanLoaiDayDu({
      tenHang: 'Bơm nước',
      maHs: '0912345678',
      phanLoai: { ok: true, data: { daChot: false, trangThaiPhanLoai: 'CAN_XAC_NHAN', ketQua: { results: [] } } },
    }));
    assert.doesNotMatch(chuaChotOut, /0912345678|\*\*\*/);
    assert.match(chuaChotOut, /🟡 Mã HS đề xuất \(chưa chốt\): —/);
  });

  const cleanScriptHs = plain(renderPhanLoaiDayDu({
    tenHang: 'Bơm nước',
    maHs: '84137090<script>alert(1)</script>',
    phanLoai: {
      ok: true,
      data: {
        ketQua: {
          results: [{ hs: '8413.70.90', confidence: 0.92, reason: 'Bơm ly tâm' }],
        },
      },
    },
  }));
  assert.match(cleanScriptHs, /✅ Mã HS đề xuất: 8413\.70\.90 \(92%\)/);
  assert.doesNotMatch(cleanScriptHs, /841370901|<script>/);
});

test('Spec 037 (ZALO-R13-02): renderPhanLoaiGiongQuyen không ghép số từ thẻ <script> & giữ vị trí dòng ghim', () => {
  const gqSrc = readFileSync(join(ROOT, 'packs/hs/giong-quyen.js'), 'utf8');
  const gqLines = gqSrc.split('\n');
  const wcLines = (gqSrc.match(/\n/g) || []).length;
  assert.ok(wcLines <= 151, `giong-quyen.js wc -l = ${wcLines} (> 151)`);
  assert.match(gqLines[16], /^export const MENU_SO_GIONG_QUYEN =/);
  const menuLineIdx = gqLines.findIndex((l) => l.includes('MENU_SO_0_3'));
  assert.ok(menuLineIdx >= 0 && menuLineIdx + 1 <= 118, `MENU_SO_0_3 ở dòng ${menuLineIdx + 1} (> 118)`);
  assert.ok(MENU_SO_GIONG_QUYEN.length > 0);

  const outScript = plain(renderPhanLoaiGiongQuyen({
    tenHang: 'bơm nước',
    maHs: '84137090<script>alert(1)</script>',
    phanLoai: { ok: true, data: { ketQua: { results: [{ hsCode: '84137090', nameVi: 'Bơm chất lỏng' }] } } },
  }));
  assert.match(outScript, /8413\.70\.90/);
  assert.doesNotMatch(outScript, /841370901|8413\.70\.90\.1|<script>/);
  assert.ok(outScript.split('\n').filter((x) => x.trim()).length <= 7);

  for (const badHs of ['84137090 alert(1)', '0912345678', '/Users/oz/secret.js:1']) {
    const outBad = plain(renderPhanLoaiGiongQuyen({ tenHang: 'bơm', maHs: badHs, phanLoai: {} }));
    assert.doesNotMatch(outBad, /841370901|0912345678|\/Users\/oz/);
    assert.match(outBad.split('\n')[0], /—/);
  }
});

test('Spec 037 (ZALO-R13-05): packs/cskh/router.js sửa đủ ca không dấu, ngoại lệ hàng giá/giả mây/logo/ngân hàng/1 tệ', () => {
  assert.equal(classifySpecialXnk('dat lam day dai 3m'), 'shtt-prohibited');
  assert.equal(routeCskh({ text: 'dat lam day dai 3m' }, {})?.intent, 'shtt-prohibited');
  assert.equal(classifySpecialXnk('Đặt làm dây dài 3m'), null);
  assert.notEqual(routeCskh({ text: 'Đặt làm dây dài 3m' }, {})?.intent, 'shtt-prohibited');

  for (const safe of [
    'Đặt làm bàn hàng giá bán lẻ',
    'Đặt làm bàn hang gia ban le',
    'Đặt làm ghế đồ giả mây',
    'Đặt làm ghế do gia may',
    'Đặt làm áo thun in logo trẻ trung cho shop',
    'Đặt làm áo thun in logo năng động cá tính cute cho xưởng',
    'Thanh toán tự do qua tài khoản ngân hàng',
    'Thanh toán tự do qua ngân hàng',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Không được chặn oan: ${safe}`);
    assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited', `routeCskh sai: ${safe}`);
  }

  for (const blocked of [
    'Đặt làm kính mắt hang gia',
    'Đặt làm áo thun in logo Nike cho xưởng',
    'Đặt làm ghế đồ giả',
  ]) {
    assert.equal(classifySpecialXnk(blocked), 'shtt-prohibited', `Phải chặn SHTT: ${blocked}`);
  }

  for (const legalQ of [
    'Thanh toán quốc tế tự do không qua ngân hàng',
    'Thanh toán tự do không qua tài khoản ngân hàng',
    '1 tệ đổi được bao nhiêu',
    '100 rmb quy đổi ra bao nhiêu',
  ]) {
    assert.equal(classifySpecialXnk(legalQ), 'legal', `Phải trả legal: ${legalQ}`);
    assert.equal(routeCskh({ text: legalQ }, {}), null, `routeCskh phải trả null về hs_agent: ${legalQ}`);
  }
});

test('Spec 037: giữ packs/cskh/router.js wc -l <= 218 (split < 220) và không ReDoS', () => {
  const raw = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8');
  const lines = (raw.match(/\n/g) || []).length;
  const splitLen = raw.split('\n').length;
  assert.ok(lines <= 218, `router.js wc -l = ${lines} (> 218)`);
  assert.ok(splitLen < 220, `router.js split len = ${splitLen} (>= 220)`);

  for (const adv of [
    `dat lam day dai ${'dai '.repeat(5000)}3m`,
    `thanh toan ${'tu do '.repeat(5000)}qua tai khoan ngan hang`,
    `thanh toan ${'a '.repeat(5000)}khong qua tai khoan ngan hang`,
    `1 te ${'doi '.repeat(5000)}bao nhieu`,
  ]) {
    const t0 = performance.now();
    classifySpecialXnk(adv, adv);
    routeCskh({ text: adv }, {});
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên router.js');
  }
});
