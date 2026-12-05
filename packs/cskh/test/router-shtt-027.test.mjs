// Kiểm thử TDD ZALO-R7-02: mở rộng BRANDS, bắt tỷ lệ 1:1 / hàng f1 / auth tuồn, tỷ giá/đổi tệ chợ đen -> legal, miễn oan logo lành tính & phụ kiện đa mẫu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { normVi } from '../../../core/text.js';
import { classifySpecialXnk, routeCskh } from '../router.js';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');

test('ZALO-R7-02: chặn hãng mới, tỷ lệ 1:1, hàng f1, auth tuồn & giữ chặn logo hãng', () => {
  const blocked = [
    'Gia cong kinh Chrome Hearts',
    'Tim xuong may tui Goyard 0912345678',
    'Gia cong kinh Gentle Monster va Ray-Ban 0912345678',
    'Dat xuong may ao Stussy, MLB, Miu Miu, Celine 0912345678',
    'Tim xuong lam tui Loewe, Bottega, Givenchy, Valentino, MCM 0912345678',
    'Gia cong ao khoac Moncler, Arcteryx 0912345678',
    'Tim xuong trang suc Pandora, Swarovski, Tiffany 0912345678',
    'Dat lam dong ho Tag Heuer, Tissot, Hublot, Patek 0912345678',
    'Tim xuong lam giay Asics, Fila, Mizuno, Reebok, Skechers 0912345678',
    'Gia cong quan ao Levis, Calvin Klein, Tommy 0912345678',
    'Tim xuong lam hang ty le 1:1 0912345678',
    'Tim xuong lam giay ti le 1/1 0912345678',
    'Tim xuong lam hang f1 0912345678',
    'Dat nguon ban f1 va giay f1 0912345678',
    'Tim nguon hang auth tuon 0912345678',
    'Tim nguon hang tuon va tuon xuong 0912345678',
    'Gia cong tui in logo Chanel',
    'Gia cong ao OEM logo Onitsuka',
    'Gia cong ao dong phuc logo Nike 0912345678',
    'Tim nguon si op lung in logo Apple 0912345678',
    'Tim nguon si tui xach Apple 0912345678',
  ];

  for (const q of blocked) {
    assert.equal(classifySpecialXnk(normVi(q), q), 'shtt-prohibited', `Phải chặn classifySpecialXnk: ${q}`);
    const r = routeCskh({ text: q }, {});
    assert.equal(r?.intent, 'shtt-prohibited', `Phải chặn routeCskh: ${q}`);
    assert.equal(r?.tier, 0);
  }
});

test('ZALO-R7-02: tỉ giá / đổi tệ chợ đen trả legal và routeCskh null (không rơi báo cước/nhầm cao tệ)', () => {
  for (const q of [
    'Ben em tinh ti gia cho den sao a?',
    'Doi te cho den khi nhap hang tinh sao?',
  ]) {
    assert.equal(classifySpecialXnk(normVi(q), q), 'legal', `Phải trả legal: ${q}`);
    assert.equal(routeCskh({ text: q }, {}), null, `routeCskh phải trả null: ${q}`);
  }

  const freight = 'Báo cước 20kg giá VND sao cao tệ vậy';
  assert.notEqual(classifySpecialXnk(normVi(freight), freight), 'legal');
  assert.equal(routeCskh({ text: freight }, {})?.intent, 'bao-cuoc');
});

test('ZALO-R7-02: không chặn oan 4 ca logo lành tính & 2 ca phụ kiện đa mẫu/tính từ xen giữa', () => {
  const rViet = routeCskh({ text: 'Gia cong tui in logo thuong hieu Viet' }, {});
  assert.notEqual(classifySpecialXnk(normVi('Gia cong tui in logo thuong hieu Viet'), 'Gia cong tui in logo thuong hieu Viet'), 'shtt-prohibited');
  assert.ok(['tu-van', 'rfq'].includes(rViet?.intent), `Kỳ vọng tu-van hoặc rfq, nhận ${rViet?.intent}`);

  const rEng = routeCskh({ text: 'Gia cong hop in logo tieng Anh' }, {});
  assert.notEqual(classifySpecialXnk(normVi('Gia cong hop in logo tieng Anh'), 'Gia cong hop in logo tieng Anh'), 'shtt-prohibited');
  assert.ok(['tu-van', 'rfq'].includes(rEng?.intent), `Kỳ vọng tu-van hoặc rfq, nhận ${rEng?.intent}`);

  const rSchool = routeCskh({ text: 'Gia cong ao dong phuc logo truong hoc 0912345678' }, {});
  assert.notEqual(classifySpecialXnk(normVi('Gia cong ao dong phuc logo truong hoc 0912345678'), 'Gia cong ao dong phuc logo truong hoc 0912345678'), 'shtt-prohibited');
  assert.equal(rSchool?.intent, 'chot-uy-thac');

  const rBold = routeCskh({ text: 'Gia cong tui xach logo noi bat 0912345678' }, {});
  assert.notEqual(classifySpecialXnk(normVi('Gia cong tui xach logo noi bat 0912345678'), 'Gia cong tui xach logo noi bat 0912345678'), 'shtt-prohibited');
  assert.equal(rBold?.intent, 'chot-uy-thac');

  for (const acc of [
    'Tim nguon si op lung cho iPhone 15 va Samsung S24 ve ban',
    'Tim nguon si cap sac nhanh Apple ve ban',
  ]) {
    assert.notEqual(classifySpecialXnk(normVi(acc), acc), 'shtt-prohibited', `Không được chặn oan phụ kiện: ${acc}`);
    assert.notEqual(routeCskh({ text: acc }, {})?.intent, 'shtt-prohibited', `routeCskh không được chặn oan: ${acc}`);
  }
});

test('ZALO-R7-02: chống ReDoS và giữ packs/cskh/router.js < 220 dòng', () => {
  for (const adv of [
    `gia cong ${'a '.repeat(15000)}logo chrome hearts`,
    `op lung ${'nhanh '.repeat(15000)}iphone 15 pro max`,
    `doi te ${'abc '.repeat(10000)}cho den`,
  ]) {
    const t0 = performance.now();
    classifySpecialXnk(adv, adv);
    routeCskh({ text: adv }, {});
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên router.js');
  }

  const raw = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8');
  assert.ok(raw.split('\n').length < 220, `router.js hiện có ${raw.split('\n').length} dòng (phải < 220)`);
});
