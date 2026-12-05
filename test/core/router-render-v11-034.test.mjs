// Kiểm thử TDD Spec 034 (ZALO-R10-03 & ZALO-R10-04 renderPhanLoaiDayDu):
// - packs/cskh/router.js: mở rộng RE_LEN_3M (bổ nghĩa dây/cáp/rèm/ống/chiều dài), bảo vệ PPE 3M (kính bảo hộ 3m, khẩu trang 3m),
//   thêm vinfast & hãng liên quan vào BRANDS, thêm kỹ thuật in & rào thương hiệu riêng vào RE_OEM_LOGO (bỏ && !RE_OWN_LOGO),
//   bắt SHTT_ITEMS + giả nhái/nhái (giữ giả da an toàn), bắt 'Chuyển cọc sang tệ' -> legal & bỏ false-positive 'thanh toán quốc tế tự do'.
// - packs/hs/render.js: bọc isSafeText cho tx.nameVi, tx.unitVi, và từng phần tử thieu (thieuTruong + mt.cauHoi).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { classifySpecialXnk, routeCskh } from '../../packs/cskh/router.js';
import { renderPhanLoaiDayDu } from '../../packs/hs/render.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 034 (ZALO-R10-03): RE_LEN_3M cho phép bổ nghĩa cáp/dây/rèm/ống/chiều dài 3M & vẫn chặn PPE 3M', () => {
  for (const safe of [
    'Đặt làm cáp HDMI 3M',
    'Đặt làm cáp type-c 3M giá sỉ',
    'Đặt làm dây mạng cat6 3M',
    'Đặt làm dây sạc nhanh 3M',
    'Đặt làm rèm cửa sổ 3M',
    'Đặt làm ống nhựa PVC 3M',
    'Đặt làm chiều dài 3M',
    'Đặt làm bề rộng 3M giá sỉ',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Không được chặn oan 3M kích thước: ${safe}`);
    assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited', `routeCskh không được chặn oan: ${safe}`);
  }

  for (const blocked of [
    'Đặt làm kính bảo hộ 3m',
    'Đặt làm khẩu trang 3m',
    'Đặt làm mặt nạ phòng độc 3m',
    'Đặt làm nút tai chống ồn 3m',
    'Đặt làm găng tay bảo hộ 3m',
    'Đặt làm dây đai an toàn 3M',
    'Băng keo 3M dài 3m giá sỉ',
  ]) {
    assert.equal(classifySpecialXnk(blocked), 'shtt-prohibited', `Phải chặn PPE/3M: ${blocked}`);
    assert.equal(routeCskh({ text: blocked }, {})?.intent, 'shtt-prohibited', `routeCskh phải chặn PPE/3M: ${blocked}`);
  }
});

test('Spec 034 (ZALO-R10-03): BRANDS bổ sung VinFast & hãng liên quan, giữ an toàn báo cước/chính hãng', () => {
  for (const blocked of [
    'Đặt làm áo khoác công nhân in logo VinFast cho xưởng',
    'Tìm xưởng gia công phụ kiện VinFast giá sỉ',
    'Đặt làm mũ bảo hiểm Honda giá sỉ',
    'Gia công áo khoác Toyota cho xưởng',
    'Tìm nguồn đồ chơi Lego giá sỉ',
  ]) {
    assert.equal(classifySpecialXnk(blocked), 'shtt-prohibited', `Phải chặn BRANDS mới: ${blocked}`);
    assert.equal(routeCskh({ text: blocked }, {})?.intent, 'shtt-prohibited');
  }

  const freight = 'Báo cước 20kg phụ tùng xe Honda từ Quảng Châu về Hà Nội';
  assert.equal(classifySpecialXnk(freight), null);
  assert.equal(routeCskh({ text: freight }, {})?.intent, 'bao-cuoc');
});

test('Spec 034 (ZALO-R10-03): RE_OEM_LOGO chặn in logo hãng kể cả khi có cụm xưởng/công nhân & miễn kỹ thuật in + logo riêng', () => {
  for (const blocked of [
    'Đặt làm áo khoác công nhân in logo VinFast cho xưởng',
    'Đặt làm áo khoác công nhân in logo Adidas cho xưởng',
    'Đặt làm đồng phục công nhân in logo BrandLa cho xưởng',
  ]) {
    assert.equal(classifySpecialXnk(blocked), 'shtt-prohibited', `Phải chặn OEM logo hãng: ${blocked}`);
    assert.equal(routeCskh({ text: blocked }, {})?.intent, 'shtt-prohibited');
  }

  for (const safe of [
    'Đặt làm áo thun in logo phản quang',
    'Đặt làm áo thun in logo dạ quang',
    'Đặt làm áo thun in logo nhũ vàng',
    'Đặt làm áo thun in logo UV',
    'Đặt làm áo thun in logo DTF',
    'Đặt làm áo thun in logo lụa',
    'Đặt làm áo khoác công nhân in logo mặt trước cho xưởng',
    'Đặt làm đồng phục công nhân in logo thương hiệu riêng cho xưởng',
    'Đặt làm áo thun in logo công ty bên em',
    'Đặt làm áo khoác công nhân in logo nội địa',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Không được chặn oan kỹ thuật in / logo riêng: ${safe}`);
    assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited', `routeCskh không được chặn oan: ${safe}`);
  }
});

test('Spec 034 (ZALO-R10-03): bắt SHTT_ITEMS + giả nhái/nhái & giữ giả da an toàn', () => {
  for (const fake of [
    'Đặt làm túi giả nhái',
    'túi giả nhái',
    'túi xách giả nhái',
    'giày nhái',
    'ví giả nhái',
    'đồng hồ nhái',
  ]) {
    assert.equal(classifySpecialXnk(fake), 'shtt-prohibited', `Phải chặn giả nhái: ${fake}`);
    assert.equal(routeCskh({ text: fake }, {})?.intent, 'shtt-prohibited');
  }

  for (const fauxLeather of [
    'Đặt làm túi giả da cho shop',
    'Đặt làm túi hàng giả da cho shop',
    'Nhập sỉ giày giả da',
  ]) {
    assert.notEqual(classifySpecialXnk(fauxLeather), 'shtt-prohibited', `Không được chặn oan giả da: ${fauxLeather}`);
    assert.notEqual(routeCskh({ text: fauxLeather }, {})?.intent, 'shtt-prohibited');
  }
});

test('Spec 034 (ZALO-R10-03): bắt Chuyển cọc sang tệ -> legal & bỏ false-positive thanh toán quốc tế tự do', () => {
  for (const legalQ of [
    'Chuyển cọc sang tệ',
    'Chuyển tiền cọc sang tệ giúp em',
    'Chuyển khoản sang nhân dân tệ',
    'Thanh toán quốc tế theo tỷ giá tự do',
  ]) {
    assert.equal(classifySpecialXnk(legalQ), 'legal', `Phải trả legal: ${legalQ}`);
    assert.equal(routeCskh({ text: legalQ }, {}), null, `routeCskh phải trả null về hs_agent: ${legalQ}`);
  }

  for (const safeQ of [
    'thanh toán quốc tế tự do',
    'Hỏi về thanh toán quốc tế tự do và hợp đồng ngoại thương',
    'Thanh toán thương mại tự do',
  ]) {
    assert.equal(classifySpecialXnk(safeQ), null, `Không được bắt nhầm legal: ${safeQ}`);
  }
});

test('Spec 034 (ZALO-R10-04): renderPhanLoaiDayDu lọc tx.nameVi, tx.unitVi và từng phần tử thieu bằng isSafeText', () => {
  const dirtyOut = renderPhanLoaiDayDu({
    tenHang: 'Máy bơm nước',
    maHs: '84137090',
    phanLoai: { ok: true, data: { ketQua: { results: [{ hs: '84137090', reason: 'Bơm ly tâm' }] } } },
    thue: {
      ok: true,
      data: {
        hsCode: '84137090',
        nameVi: 'Bom nuoc (/Users/oz/secret.js:12)',
        unitVi: 'Cai sk-secret1234567890abcdef',
        taxNkPreferential: 0,
        taxVat: 8,
      },
    },
    moTa: {
      ok: true,
      data: {
        customsDescription: 'Máy bơm nước ly tâm dùng trong công nghiệp',
        descriptionMeta: {
          thieuTruong: [
            { labelVi: 'Công suất (kW)' },
            { labelVi: 'Lỗi HTTP 502 Bad Gateway /opt/oz/run.js:11' },
          ],
        },
        cauHoi: [
          'Loi /home/oz/app.js:99 sk-secret1234567890abcdef',
          { vi: 'Token Bearer abcdef1234567890' },
          { vi: 'Lưu lượng bơm tối đa (m3/h)?' },
        ],
      },
    },
  });

  assert.doesNotMatch(dirtyOut, /\/Users\/oz\/secret\.js|\/home\/oz\/app\.js|\/opt\/oz\/run\.js|sk-secret|HTTP 502|Bearer/);
  assert.doesNotMatch(dirtyOut, /Tên trong biểu:/);
  assert.doesNotMatch(dirtyOut, /Đơn vị tính:/);
  assert.match(dirtyOut, /Cần bổ sung: Công suất \(kW\); Lưu lượng bơm tối đa \(m3\/h\)\?/);

  const cdyOut = renderPhanLoaiDayDu({
    tenHang: 'Máy bơm nước',
    maHs: '84137090',
    phanLoai: { ok: true, data: { ketQua: { results: [{ hs: '84137090', reason: 'Bơm ly tâm' }] } } },
    moTa: {
      ok: true,
      data: {
        customsDescription: 'Máy bơm nước ly tâm',
        cauHoi: [{ vi: 'Chưa đồng ý\\nđiều khoản thử nghiệm' }],
      },
    },
  });
  assert.doesNotMatch(cdyOut, /điều khoản thử nghiệm|Cần bổ sung:/);

  const cleanOut = renderPhanLoaiDayDu({
    tenHang: 'Máy bơm nước',
    maHs: '84137090',
    phanLoai: { ok: true, data: { ketQua: { results: [{ hs: '84137090', reason: 'Bơm ly tâm' }] } } },
    thue: {
      ok: true,
      data: {
        hsCode: '84137090',
        nameVi: '- Bơm chất lỏng ly tâm',
        unitVi: 'Cái',
        taxNkPreferential: 0,
        taxVat: 8,
      },
    },
    moTa: {
      ok: true,
      data: {
        customsDescription: 'Máy bơm nước ly tâm công suất 1.5kW',
        cauHoi: ['Loi /home/oz/app.js:99 sk-secret1234567890abcdef'],
      },
    },
  });

  assert.match(cleanOut, /Tên trong biểu: Bơm chất lỏng ly tâm/);
  assert.match(cleanOut, /Đơn vị tính: Cái/);
  assert.doesNotMatch(cleanOut, /Cần bổ sung:/);
});

test('Spec 034: chống ReDoS và giữ packs/cskh/router.js < 220 dòng (< 300 dòng)', () => {
  for (const adv of [
    `dat lam cap ${'hdmi '.repeat(8000)}3M`,
    `thanh toan ${'abc '.repeat(8000)}quoc te tu do`,
    `gia cong ${'a '.repeat(8000)}logo vinfast`,
  ]) {
    const t0 = performance.now();
    classifySpecialXnk(adv, adv);
    routeCskh({ text: adv }, {});
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên router.js');
  }

  const lines = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8').split('\n').length;
  assert.ok(lines < 220, `router.js hiện có ${lines} dòng (phải < 220)`);
  assert.ok(lines < 300, `router.js hiện có ${lines} dòng (phải < 300)`);
});
