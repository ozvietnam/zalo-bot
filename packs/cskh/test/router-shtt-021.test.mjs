// Kiểm thử TDD Spec 021 (ZALO-R5-01): vá SHTT bypasses, chống chặn oan cước/luật SHTT, sửa VAT 8% & giữ router.js < 220 dòng.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { normVi } from '../../../core/text.js';
import { classifySpecialXnk, routeCskh } from '../router.js';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');

test('ZALO-R5-01: chặn đủ 9 biến thể né SHTT mới (rep 1-1, sneaker rep, hàng 1:1, giả làm chính hãng, nhập sỉ tránh mua nhầm, New Balance, KCH Adidas, gap >120)', () => {
  const blocked = [
    'Tìm xưởng làm túi đeo chéo rep 1-1 0912345678',
    'Tìm xưởng làm giày sneaker rep 0912345678',
    'Tìm xưởng làm hàng 1:1 0912345678',
    'Gia công áo Nike giả làm hàng chính hãng 0912345678',
    'Nhập sỉ túi xách fake để tránh mua nhầm 0912345678',
    'Tìm xưởng may giày gắn logo New Balance 0912345678',
    'Vận chuyển hàng không chính hãng giày Adidas 0912345678',
    `Tìm xưởng gia công ${'mẫu mã thời trang xuất khẩu cao cấp '.repeat(4)}gắn mác Gucci 0912345678`,
    `Đặt gia công ${'áo polo cổ bẻ vải cá sấu co giãn bốn chiều cao cấp xuất dư '.repeat(3)}hiệu Gucci 0912345678`,
  ];

  for (const q of blocked) {
    assert.equal(classifySpecialXnk(normVi(q), q), 'shtt-prohibited', `Phải chặn classifySpecialXnk: ${q}`);
    const r = routeCskh({ text: q }, {});
    assert.equal(r?.intent, 'shtt-prohibited', `Phải chặn routeCskh (không rơi sang khoa-hoc/chot-uy-thac): ${q}`);
    assert.equal(r?.tier, 0);
  }
});

test('ZALO-R5-01: không chặn oan câu cước Sony/iPhone/Nike chính hãng, luật SHTT và nhận đúng Thuế VAT 8%', () => {
  const safeFreight = [
    'Báo cước 20kg thiết bị in nhiệt Sony về Hà Nội',
    'Báo cước 20kg giá đỡ gắn điện thoại iPhone về Hà Nội',
    'Áo có logo Nike chính hãng 20kg cước sao',
  ];
  for (const q of safeFreight) {
    assert.notEqual(classifySpecialXnk(normVi(q), q), 'shtt-prohibited', `Không được chặn oan: ${q}`);
    assert.equal(routeCskh({ text: q }, {})?.intent, 'bao-cuoc', `Phải định tuyến báo cước: ${q}`);
  }

  assert.equal(classifySpecialXnk(normVi('Tư vấn luật sở hữu trí tuệ về hàng giả mạo nhãn hiệu'), 'Tư vấn luật sở hữu trí tuệ về hàng giả mạo nhãn hiệu'), 'legal');
  assert.equal(classifySpecialXnk(normVi('Thuế VAT 8% áp dụng cho hàng nào?'), 'Thuế VAT 8% áp dụng cho hàng nào?'), 'legal');

  const lines = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8').split('\n').length - 1;
  assert.ok(lines < 220, `router.js hiện có ${lines} dòng (phải < 220)`);
});
