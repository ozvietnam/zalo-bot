// Kiểm thử hồi quy ZALO-R4-02: bịt 4 đường né SHTT trên packs/cskh/router.js & bảo toàn ca sạch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { normVi } from '../../../core/text.js';
import { classifySpecialXnk, routeCskh } from '../router.js';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');

test('ZALO-R4-02: bịt đủ 4 đường né SHTT (không chính hãng, replica/rep, prevention+xưởng, gap xa/không chữ logo & brand mới)', () => {
  const blocked = [
    // 1) "không/chưa/phi chính hãng" không bao giờ miễn trừ thương hiệu
    'Xưởng gia công túi Dior không chính hãng 0912345678',
    'Tìm xưởng sản xuất giày Nike chưa chính hãng 0912345678',
    'Đặt túi Gucci phi chính hãng',
    // 2) replica 1:1 và rep theo ngữ cảnh sản phẩm
    'Túi xách replica 1:1 0912345678',
    'Tìm nguồn giày replica giá sỉ',
    'Báo giá hàng rep 0912345678',
    'Nhập lô giay rep và tui rep về HN',
    'Tìm nguồn áo rep, đồng hồ rep, dép rep',
    // 3) Prevention giả mạo đi kèm ý định đặt xưởng / gia công
    'Tìm xưởng gia công túi xách fake để tránh mua nhầm 0912345678',
    'Đặt xưởng may áo polo fake tránh mua nhầm',
    // 4) Khoảng cách dài tới brand + gắn/thêu/in không cần chữ "logo" + brand mở rộng
    'Tìm xưởng gia công túi xách nữ da bò cao cấp màu đen quai xích gắn Gucci 0912345678',
    'Tìm xưởng may áo polo thêu logo con cá sấu Lacoste 0912345678',
    'Tìm xưởng gia công đồng hồ đính Cartier 0912345678',
    'Xưởng may áo khoác thêu Versace 0912345678',
    'Đặt làm túi da gắn Fendi hoặc Coach hay Michael Kors 0912345678',
    'Xưởng may polo Lacoste, Zara, Uniqlo, Supreme, Puma, Converse, Vans, Crocs, Jordan, Omega 0912345678',
  ];

  for (const q of blocked) {
    assert.equal(classifySpecialXnk(normVi(q), q), 'shtt-prohibited', `Phải chặn classifySpecialXnk: ${q}`);
    assert.equal(routeCskh({ text: q }, {})?.intent, 'shtt-prohibited', `Phải chặn routeCskh: ${q}`);
  }
});

test('ZALO-R4-02: không chặn oan hàng chính hãng, thương hiệu riêng, máy in, Made in Jordan hay rep tin nhắn', () => {
  const safe = [
    'Đồ giá mềm in logo thương hiệu riêng',
    'Hàng gia công thương hiệu mới không có giấy ủy quyền hãng nào cả',
    'Tìm nguồn hàng gia dụng Sony chính hãng',
    'Cách phân biệt túi Gucci thật giả tránh mua nhầm',
    'Cách phân biệt máy Apple thật giả tránh mua nhầm',
    'Anh ơi rep tin nhắn giúp em nhé',
    'Báo cước 20kg máy in Samsung từ Quảng Châu về Hà Nội',
    'Báo cước 20kg áo thun Made in Jordan từ Quảng Châu về Hà Nội',
    'Dự định nhập hàng Apple chính hãng về bán',
    'Gửi đường hàng không Apple chính hãng 10kg về Hà Nội',
  ];

  for (const q of safe) {
    assert.notEqual(classifySpecialXnk(normVi(q), q), 'shtt-prohibited', `Không được chặn oan: ${q}`);
    assert.notEqual(routeCskh({ text: q }, {})?.intent, 'shtt-prohibited', `routeCskh không được chặn oan: ${q}`);
  }

  assert.equal(routeCskh({ text: 'Báo cước 20kg máy in Samsung từ Quảng Châu về Hà Nội' }, {})?.intent, 'bao-cuoc');
  assert.equal(routeCskh({ text: 'Báo cước 20kg áo thun Made in Jordan từ Quảng Châu về Hà Nội' }, {})?.intent, 'bao-cuoc');

  const routerLines = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8').split('\n').length;
  assert.ok(routerLines < 220, `router.js có ${routerLines} dòng (phải < 220)`);
});
