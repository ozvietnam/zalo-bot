// Kiểm thử TDD Spec 023 (ZALO-R6-02): bịt né SHTT (1/1, fake1:1, siêu cấp, like auth, OEM logo, KCH không dấu hiệu cước), tỷ giá tự do -> legal, giữ sạch ốp lưng iPhone & cao tệ vậy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { normVi } from '../../../core/text.js';
import { classifySpecialXnk, routeCskh } from '../router.js';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');

test('ZALO-R6-02: chặn đủ các đường né SHTT mới (1/1, fake1:1, siêu cấp, like auth, Onitsuka/OEM logo, gửi hàng KCH thiếu dấu hiệu cước)', () => {
  const blocked = [
    'Tìm xưởng làm hàng 1/1 0912345678',
    'Đặt làm túi xách 1/1 0912345678',
    'Tìm xưởng làm giày rep 1/1 0912345678',
    'Tìm xưởng làm giày fake1:1 0912345678',
    'Tìm xưởng làm túi fake1/1 0912345678',
    'Đặt giày superfake1:1 0912345678',
    'Tìm xưởng làm dép rep1:1 0912345678',
    'Tìm xưởng làm hàng siêu cấp 0912345678',
    'Tìm xưởng làm giày siêu cấp 0912345678',
    'Đặt làm giày thể thao nam siêu cấp 0912345678',
    'Tìm nguồn túi xách like auth 0912345678',
    'Gia công giày OEM logo Onitsuka 0912345678',
    'Tìm xưởng làm giày Onitsuka Tiger 0912345678',
    'Gia công giày OEM logo Asics 0912345678',
    'OEM túi xách logo MLB 0912345678',
    'gửi hàng không chính hãng về Hà Nội 0912345678',
    'Vận chuyển hàng không chính hãng về TP.HCM 0912345678',
    'Gửi hàng không chính hãng 20kg giày Nike về Hà Nội',
    'Tìm xưởng làm ốp lưng gắn logo Apple 0912345678',
    'Tìm nguồn sỉ ốp lưng iPhone fake 0912345678',
    'Tìm nguồn sỉ ốp lưng iPhone siêu cấp 0912345678',
  ];

  for (const q of blocked) {
    assert.equal(classifySpecialXnk(normVi(q), q), 'shtt-prohibited', `Phải chặn classifySpecialXnk: ${q}`);
    const r = routeCskh({ text: q }, {});
    assert.equal(r?.intent, 'shtt-prohibited', `Phải chặn routeCskh: ${q}`);
    assert.equal(r?.tier, 0);
  }
});

test('ZALO-R6-02: không chặn oan hàng cao cấp, logo riêng, cước hàng không chính hãng, phụ kiện iPhone/Samsung', () => {
  const safeNotBlocked = [
    'Tìm xưởng làm hàng cao cấp 0912345678',
    'Gia công giày OEM logo thương hiệu riêng 0912345678',
    'Tìm xưởng gia công áo logo riêng của mình 0912345678',
    'Tìm xưởng gia công túi vải in logo công ty bên em 0912345678',
    'Tìm nguồn sỉ ốp lưng iPhone về bán',
    'Tìm nguồn sỉ cường lực iPhone và bao da Samsung về bán',
    'Nhập sỉ cáp sạc iPhone và dây đeo Apple về bán',
    'Cách phân biệt hàng siêu cấp và hàng like auth để tránh mua nhầm',
  ];
  for (const q of safeNotBlocked) {
    assert.notEqual(classifySpecialXnk(normVi(q), q), 'shtt-prohibited', `Không được chặn oan classifySpecialXnk: ${q}`);
    assert.notEqual(routeCskh({ text: q }, {})?.intent, 'shtt-prohibited', `Không được chặn oan routeCskh: ${q}`);
  }

  const airFreight = [
    'Gửi hàng không chính hãng 20kg về Hà Nội',
    'Cước hàng không chính hãng về HN',
    'Gửi đường hàng không Apple chính hãng 10kg về Hà Nội',
    'Báo cước gửi hàng 1/1/2026 20kg về Hà Nội',
  ];
  for (const q of airFreight) {
    assert.notEqual(classifySpecialXnk(normVi(q), q), 'shtt-prohibited', `Giữ hồi quy hàng không: ${q}`);
    assert.equal(routeCskh({ text: q }, {})?.intent, 'bao-cuoc', `Phải trả bao-cuoc: ${q}`);
  }
});

test('ZALO-R6-02: tỷ giá tự do về legal (không rẽ chot-uy-thac), cao tệ vậy giữ nguyên bao-cuoc & ReDoS/độ dài router.js', () => {
  for (const legalQ of [
    'Cho hỏi tỷ giá tự do khi ủy thác là bao nhiêu ạ 0912345678',
    'Ủy thác nhập hàng tính theo tỷ giá chợ đen thế nào 0912345678',
  ]) {
    assert.equal(classifySpecialXnk(normVi(legalQ), legalQ), 'legal', `Phải trả legal: ${legalQ}`);
    assert.equal(routeCskh({ text: legalQ }, {}), null, `routeCskh không được rẽ chot-uy-thac: ${legalQ}`);
  }

  for (const freightQ of [
    'Báo cước 20kg báo giá VND sao cao tệ vậy',
    'Báo cước 10kg giá VND sao tệ thế',
  ]) {
    assert.notEqual(classifySpecialXnk(normVi(freightQ), freightQ), 'legal', `Không được nhảy legal: ${freightQ}`);
    assert.equal(routeCskh({ text: freightQ }, {})?.intent, 'bao-cuoc', `Phải trả bao-cuoc: ${freightQ}`);
  }

  for (const adv of [
    `gia cong ${'a '.repeat(15000)}logo onitsuka`,
    `quy doi vnd ${'abc '.repeat(10000)}cao te vay`,
    `op lung ${'x '.repeat(15000)}iphone`,
  ]) {
    const t0 = performance.now();
    classifySpecialXnk(adv, adv);
    routeCskh({ text: adv }, {});
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên router.js');
  }

  const raw = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8');
  assert.ok(raw.split('\n').length < 220, `router.js hiện có ${raw.split('\n').length} dòng (phải < 220)`);
});
