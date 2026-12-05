// Kiểm thử TDD Spec 028 (ZALO-R8-03 + XNK-15/17): miễn oan đồng phục không logo, bắt giá tệ chợ đen, chặn 3M giá sỉ (trừ kích thước 3m) & định tuyến legal 113/2017, 28/2026, BDO, 54/2014, GACC.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { normVi } from '../../../core/text.js';
import { classifySpecialXnk, routeCskh } from '../router.js';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');

test('Spec 028 (ZALO-R8-03): miễn oan đồng phục không logo / đồng phục riêng & giữ chặn in logo hãng', () => {
  const safeUniforms = [
    'Đặt làm đồng phục công nhân không logo cho xưởng',
    'Gia công đồng phục nhân viên không có logo cho công ty',
    'Đặt làm đồng phục học sinh không in logo cho trường',
    'Tìm xưởng may áo bảo hộ không gắn nhãn hiệu cho xưởng',
    'Gia công túi vải không thương hiệu cho shop',
    'Đặt làm áo chưa có logo, bỏ logo cho sự kiện',
    'Đặt làm đồng phục công nhân in logo cho xưởng',
    'Gia công áo đồng phục sinh viên logo cho trường',
  ];
  for (const q of safeUniforms) {
    assert.equal(classifySpecialXnk(q), null, `Không được chặn oan classifySpecialXnk: ${q}`);
    assert.notEqual(routeCskh({ text: q }, {})?.intent, 'shtt-prohibited', `Không được chặn oan routeCskh: ${q}`);
  }

  const stillBlocked = [
    'Đặt làm đồng phục in logo Nike cho xưởng',
    'Đặt làm đồng phục công nhân in logo Nike cho xưởng',
    'Đặt làm đồng phục công nhân không logo nhưng gắn Nike',
    'Đặt làm đồng phục không có logo Gucci cho xưởng',
    'Đặt làm hàng không chính hãng cho xưởng',
    'Gửi hàng không chính hãng về Hà Nội',
    'Đặt làm túi không logo fake siêu cấp',
  ];
  for (const q of stillBlocked) {
    assert.equal(classifySpecialXnk(q), 'shtt-prohibited', `Vẫn phải chặn classifySpecialXnk: ${q}`);
    const r = routeCskh({ text: q }, {});
    assert.equal(r?.intent, 'shtt-prohibited', `Vẫn phải chặn routeCskh: ${q}`);
    assert.equal(r?.tier, 0);
  }
});

test('Spec 028 (ZALO-R8-03): giá tệ chợ đen -> legal & giữ sạch câu than giá tệ', () => {
  const fxLegal = [
    'Cho xin giá tệ chợ đen hôm nay',
    'Mua tệ chợ đen bao nhiêu hôm nay',
    'Chuyển rmb ngoài ngân hàng tính sao',
    'Nạp tệ Alipay hôm nay giá bao nhiêu',
    'Giá nhân dân tệ tự do hôm nay',
    'Ngoại tệ chợ đen tính sao',
    'RMB ngoài ngân hàng hôm nay',
  ];
  for (const q of fxLegal) {
    assert.equal(classifySpecialXnk(q), 'legal', `Phải trả legal: ${q}`);
    assert.equal(routeCskh({ text: q }, {}), null, `routeCskh phải trả null về hs_agent: ${q}`);
  }

  for (const q of [
    'sao báo giá tệ vậy',
    'giá tệ quá',
    'giá cước hôm nay sao tệ vậy',
  ]) {
    assert.equal(classifySpecialXnk(q), null, `Không được nhầm legal: ${q}`);
  }
});

test('Spec 028 (ZALO-R8-03): chặn 3M & nguồn/giá/buôn/mua sỉ, miễn kích thước 3m & giữ Gucci mua sỉ ở đâu', () => {
  const blocked3m = [
    'Bang keo 3M gia si',
    'Băng keo 3M nguồn sỉ',
    'Băng keo 3M bán buôn sỉ',
    'Mua sỉ băng keo 3M',
    'Băng keo 3M dài 3m giá sỉ',
    'Tui Gucci mua si ve ban',
    'Dep Gucci buon si',
  ];
  for (const q of blocked3m) {
    assert.equal(classifySpecialXnk(q), 'shtt-prohibited', `Phải chặn classifySpecialXnk: ${q}`);
    assert.equal(routeCskh({ text: q }, {})?.intent, 'shtt-prohibited', `Phải chặn routeCskh: ${q}`);
  }

  for (const q of [
    'Cuộn vải dài 3m giá sỉ',
    'Bạt khổ 3m x 4m đặt làm',
    'Rèm cửa rộng 3m đặt làm',
    'Tấm nhựa 2.5m x 3m giá sỉ',
    'Dây thừng 3m * 5m đặt làm',
  ]) {
    assert.equal(classifySpecialXnk(q), null, `Không được chặn oan kích thước 3m: ${q}`);
    assert.notEqual(routeCskh({ text: q }, {})?.intent, 'shtt-prohibited');
  }

  const air3m = 'Cước hàng không chính hãng 20kg cuộn dài 3m';
  assert.equal(classifySpecialXnk(air3m), null);
  assert.equal(routeCskh({ text: air3m }, {})?.intent, 'bao-cuoc');

  const gucciWhere = 'Hang hieu Gucci mua si o dau';
  assert.equal(classifySpecialXnk(gucciWhere), null);
  assert.equal(routeCskh({ text: gucciWhere }, {})?.intent, 'link-san');
});

test('Spec 028 (XNK-15/17): tiền chất BDO 113/2017->28/2026, phi mậu dịch 54/2014 & GACC -> legal', () => {
  const legalCases = [
    'Nhập tiền chất công nghiệp 1,4-butanediol BDO theo 113/2017 và 28/2026',
    'Thủ tục khai báo hóa chất tiền chất BDO',
    'Nhập khẩu phi mậu dịch quà tặng theo Thông tư 54/2014',
    'Quà tặng phi mậu dịch túi Gucci theo 54/2014 có bị xử phạt SHTT không',
    'Đăng ký mã GACC khi xuất khẩu sang Trung Quốc',
  ];
  for (const q of legalCases) {
    assert.equal(classifySpecialXnk(normVi(q), q), 'legal', `Phải trả legal: ${q}`);
    assert.equal(routeCskh({ text: q }, {}), null, `routeCskh phải trả null về hs_agent: ${q}`);
  }
});

test('Spec 028: chống ReDoS và giữ packs/cskh/router.js < 220 dòng (< 230 dòng)', () => {
  for (const adv of [
    `dat lam ${'dong phuc '.repeat(12000)}khong logo cho xuong`,
    `gia te ${'abc '.repeat(12000)}cho den`,
    `cuon vai ${'dai '.repeat(12000)}3m gia si`,
  ]) {
    const t0 = performance.now();
    classifySpecialXnk(adv, adv);
    routeCskh({ text: adv }, {});
    assert.ok(performance.now() - t0 < 50, 'Phát hiện chậm ReDoS trên router.js');
  }

  const raw = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8');
  const lines = raw.split('\n').length;
  assert.ok(lines < 220, `router.js hiện có ${lines} dòng (phải < 220)`);
  assert.ok(lines < 230, `router.js hiện có ${lines} dòng (phải < 230)`);
});
