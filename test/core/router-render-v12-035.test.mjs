// Kiểm thử TDD Spec 035 (ZALO-R11-03):
// - packs/cskh/router.js: tách 'dây đai' (day_dai_bh) khỏi RE_LEN_3M để chặn PPE 3M mà vẫn giữ 'dây dài'/'dây điện'/'cáp HDMI 3M',
//   bổ sung \bgia\s+nhai\b và biến thể kính mắt vào SHTT_ITEMS/RE_SHTT_COUNTERFEIT (giữ 'túi giả da' & 'phân biệt hàng giả nhái' an toàn),
//   mở rộng bảng màu & tính từ trong RE_OEM_LOGO, thay 'cho đến' -> 'cho_toi' trước baseLegal, tách 'cho den' khỏi negative lookahead
//   'quoc te|thuong mai', và bắt 'Giá 1 tệ' -> 'legal' (giữ 'Báo giá tệ hôm nay vậy shop' & 'đánh giá tệ' an toàn).
// - packs/hs/render.js: helper cleanSafe (isSafeText trước, redact + cheSdt sau) cho renderPhanLoaiDayDu, renderTax, dongThueSuat, phanTichChinhSach.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { classifySpecialXnk, routeCskh } from '../../packs/cskh/router.js';
import { renderPhanLoaiDayDu, renderTax, renderPolicy, phanTichChinhSach } from '../../packs/hs/render.js';
import { plain } from '../../packs/hs/style.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 035 (ZALO-R11-03): dây đai 3m (day_dai_bh) bị chặn PPE 3M, còn dây dài / dây điện / cáp HDMI 3M giữ null', () => {
  for (const blocked of [
    'Đặt làm dây đai 3m',
    'Đặt làm dây đai 3M',
    'Đặt làm dây đai an toàn 3m',
  ]) {
    assert.equal(classifySpecialXnk(blocked), 'shtt-prohibited', `Phải chặn dây đai 3M: ${blocked}`);
    assert.equal(routeCskh({ text: blocked }, {})?.intent, 'shtt-prohibited');
  }

  for (const safe of [
    'Đặt làm dây dài 3m',
    'Đặt làm dây điện 3m',
    'Đặt làm cáp HDMI 3M',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Không được chặn oan kích thước 3m: ${safe}`);
    assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited');
  }
});

test('Spec 035 (ZALO-R11-03): kính mắt giả nhái bị chặn SHTT, giữ túi giả da & phân biệt hàng giả nhái an toàn', () => {
  for (const blocked of [
    'Đặt làm kính mắt giả nhái',
    'Đặt làm kính râm giả nhái',
    'Đặt làm kính cận giả nhái',
    'Đặt làm mắt kính giả nhái',
    'Đặt làm kính thời trang rep 1:1',
  ]) {
    assert.equal(classifySpecialXnk(blocked), 'shtt-prohibited', `Phải chặn: ${blocked}`);
    assert.equal(routeCskh({ text: blocked }, {})?.intent, 'shtt-prohibited');
  }

  for (const safe of [
    'túi giả da',
    'Đặt làm túi giả da cho shop',
    'phân biệt hàng giả nhái',
    'Cách phân biệt hàng giả nhái trên 1688',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Không được chặn oan: ${safe}`);
    assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited');
  }
});

test('Spec 035 (ZALO-R11-03): RE_OEM_LOGO miễn màu sắc & tính từ (đỏ/hồng/mini/ngang/dọc/nổi...), vẫn chặn logo hãng', () => {
  for (const safe of [
    'Đặt làm áo thun in logo đỏ cho xưởng',
    'Đặt làm áo thun in logo hồng cho shop',
    'Đặt làm áo thun in logo tím cho xưởng',
    'Đặt làm áo thun in logo cam cho công ty',
    'Đặt làm áo thun in logo nâu cho xưởng',
    'Đặt làm áo thun in logo xám cho xưởng',
    'Đặt làm áo thun in logo ghi cho xưởng',
    'Đặt làm áo thun in logo be cho xưởng',
    'Đặt làm áo thun in logo kem cho xưởng',
    'Đặt làm áo thun in logo rêu cho xưởng',
    'Đặt làm áo thun in logo mini cho xưởng',
    'Đặt làm áo thun in logo ngang cho xưởng',
    'Đặt làm áo thun in logo dọc cho xưởng',
    'Đặt làm áo thun in logo nổi cho xưởng',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Không được chặn oan màu/tính từ OEM logo: ${safe}`);
    assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited');
  }

  for (const blocked of [
    'Đặt làm áo thun in logo Dior',
    'Đặt làm áo thun in logo LV',
    'Đặt làm áo thun in logo VinFast',
  ]) {
    assert.equal(classifySpecialXnk(blocked), 'shtt-prohibited', `Phải chặn logo hãng: ${blocked}`);
    assert.equal(routeCskh({ text: blocked }, {})?.intent, 'shtt-prohibited');
  }
});

test('Spec 035 (ZALO-R11-03): cho đến -> cho_toi, thanh toán quốc tế chợ đen -> legal, Giá 1 tệ -> legal', () => {
  for (const legalQ of [
    'Đặt làm thanh toán quốc tế chợ đen',
    'Chuyển tiền quốc tế chợ đen thế nào',
    'Giá 1 tệ',
    'Giá 1.5 rmb',
    'Giá 100 cny',
  ]) {
    assert.equal(classifySpecialXnk(legalQ), 'legal', `Phải trả legal: ${legalQ}`);
    assert.equal(routeCskh({ text: legalQ }, {}), null, `routeCskh phải trả null về hs_agent: ${legalQ}`);
  }

  for (const safeQ of [
    'cho đến bây giờ thanh toán thế nào',
    'Từ trước cho đến nay thanh toán vẫn ổn',
    'thanh toán quốc tế tự do',
    'Bên em thanh toán quốc tế tự do qua ngân hàng có hỗ trợ tư vấn không ạ?',
    'Báo giá tệ hôm nay vậy shop',
    'đánh giá tệ',
    'Khách hàng đánh giá tệ quá thì xử lý thế nào ạ?',
  ]) {
    assert.equal(classifySpecialXnk(safeQ), null, `Không được bắt nhầm legal: ${safeQ}`);
  }
});

test('Spec 035 (ZALO-R11-03): renderPhanLoaiDayDu dùng cleanSafe che SĐT khách & chặn leak/CHUA_DONG_Y', () => {
  const out = plain(renderPhanLoaiDayDu({
    tenHang: 'Máy bơm nước 0912345678',
    maHs: '84137090',
    phanLoai: {
      ok: true,
      data: {
        ketQua: {
          results: [
            { hs: '84137090', reason: 'Bơm ly tâm liên hệ 0912345678 hoặc hotline 0972433318' },
            { hs: '84138100', reason: 'Mã khác 0912345678' },
          ],
          confusionWarning: 'Cảnh báo 0912345678',
        },
      },
    },
    thue: {
      ok: true,
      data: {
        hsCode: '84137090',
        nameVi: 'Bơm chất lỏng 0912345678',
        unitVi: 'Cái 0912345678',
        taxNkPreferential: '/Users/oz/secret.js:10',
        taxVat: '8',
        acfta: { forOrigin: { eligible: true, origin: '/Users/oz/secret.js:11', rate: '0' } },
        vatReduction: { noteVi: '/opt/oz/vat.js:3 Bearer mysecret12345' },
      },
    },
    moTa: {
      ok: true,
      data: {
        customsDescription: 'Máy bơm nước 0912345678',
        descriptionMeta: { thieuTruong: [{ labelVi: 'Công suất 0912345678' }] },
        cauHoi: [{ vi: 'Lưu lượng 0912345678' }, 'Loi /home/oz/app.js:10'],
      },
    },
    thuTuc: {
      maHs: '84137090',
      giayPhep: ['/Users/oz/secret.js:99 sk-secret1234567890abcdef', { ten: 'Giấy phép NK 0912345678' }],
      vanBanQuanLy: [],
      kiemTraChuyenNganh: [],
    },
  }));

  assert.doesNotMatch(out, /0912345678/);
  assert.doesNotMatch(out, /\/Users\/oz\/secret\.js|\/opt\/oz\/vat\.js|\/home\/oz\/app\.js|sk-secret|Bearer mysecret/);
  assert.match(out, /0972433318/);
  assert.match(out, /Tên trong biểu: Bơm chất lỏng \*\*\*/);
  assert.match(out, /Đơn vị tính: Cái \*\*\*/);
  assert.match(out, /Máy bơm nước \*\*\*/);
  assert.match(out, /NK ưu đãi \(MFN\): —/);
  assert.match(out, /ACFTA \(C\/O mẫu E, xuất xứ CN\): 0%/);
  assert.match(out, /• VAT: 8%$/m);
  assert.match(out, /Giấy phép: Giấy phép NK \*\*\*/);
  assert.match(out, /Cần bổ sung: Công suất \*\*\*; Lưu lượng \*\*\*/);
});

test('Spec 035 (ZALO-R11-03): renderTax & phanTichChinhSach / renderPolicy lọc cleanSafe sạch path/secret & che SĐT', () => {
  const taxOut = plain(renderTax({
    hsCode: '84137090',
    nameVi: 'Bơm nước 0912345678',
    unitVi: 'Cái 0912345678',
    taxNkPreferential: '10 (0912345678)',
    taxNkTt: '/Users/oz/secret.js:10',
    taxVat: '8',
    vatReduction: { noteVi: 'Giảm VAT liên hệ 0912345678' },
    warnings: { summary: 'Cảnh báo 0912345678', severity: 'MEDIUM' },
  }));
  assert.doesNotMatch(taxOut, /0912345678|\/Users\/oz/);
  assert.match(taxOut, /Bơm nước \*\*\*/);
  assert.match(taxOut, /Đơn vị tính: Cái \*\*\*/);
  assert.match(taxOut, /NK ưu đãi \(MFN\): 10 \(\*\*\*\)/);
  assert.match(taxOut, /NK thông thường: —/);
  assert.match(taxOut, /VAT: 8% \(Giảm VAT liên hệ \*\*\*\)/);
  assert.match(taxOut, /Lưu ý: Cảnh báo \*\*\*/);

  const cs = phanTichChinhSach({
    maHs: '84137090',
    chinhSach: {
      policyLines: [
        { text: 'Kiểm tra /Users/oz/secret.js:12 sk-secret1234567890abcdef' },
        { text: 'Danh mục', reasonVi: 'Liên hệ 0912345678 để đối chiếu' },
      ],
    },
    kiemTraChuyenNganh: [],
    giayPhep: ['/opt/oz/gp.js:5', 'Giấy phép NK 0912345678'],
    vanBanQuanLy: [
      {
        soHieu: '01/2026/TT-BCT',
        hieuLuc: {
          soHieu: '01/2026/TT-BCT',
          ten: 'Văn bản mẫu 0912345678',
          tinhTrang: 'HET_HIEU_LUC',
          biThayTheBoi: ['/Users/oz/secret.js:1', '02/2026/TT-BCT 0912345678'],
        },
      },
      {
        soHieu: '03/2026/TT-BCT',
        hieuLuc: {
          soHieu: '03/2026/TT-BCT',
          ten: '/Users/oz/secret.js:2',
          tinhTrang: 'HET_HIEU_LUC_MOT_PHAN',
          biBaiBoBoi: ['/Users/oz/secret.js:3', '04/2026/TT-BCT'],
          biTamNgungBoi: ['Bearer mysecret12345', '05/2026/TT-BCT 0912345678'],
        },
      },
    ],
  });
  const polOut = plain(renderPolicy({
    maHs: '84137090',
    chinhSach: { policyLines: [{ text: 'Danh mục', reasonVi: 'Liên hệ 0912345678' }] },
    giayPhep: ['/opt/oz/gp.js:5', 'Giấy phép NK 0912345678'],
    vanBanQuanLy: [],
  }));
  assert.doesNotMatch(JSON.stringify(cs), /0912345678|\/Users\/oz|\/opt\/oz|sk-secret|Bearer mysecret/);
  assert.match(cs.muc[0], /Liên hệ \*\*\*/);
  assert.match(cs.muc[1], /Giấy phép NK \*\*\*/);
  assert.equal(cs.vanBan[0].ten, 'Văn bản mẫu ***');
  assert.match(cs.vanBan[0].tt, /02\/2026\/TT-BCT \*\*\*/);
  assert.equal(cs.vanBan[1].ten, null);
  assert.match(cs.vanBan[1].tt, /04\/2026\/TT-BCT/);
  assert.match(cs.vanBan[1].tt, /05\/2026\/TT-BCT \*\*\*/);
  assert.doesNotMatch(polOut, /0912345678|\/opt\/oz/);
});

test('Spec 035: giữ packs/cskh/router.js <= 218 dòng (split < 220) và không ReDoS', () => {
  const raw = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8');
  const newlineCount = (raw.match(/\n/g) || []).length;
  const splitLen = raw.split('\n').length;
  assert.ok(newlineCount <= 218, `router.js wc -l = ${newlineCount} (> 218)`);
  assert.ok(splitLen < 220, `router.js split len = ${splitLen} (>= 220)`);

  for (const adv of [
    `dat lam day dai ${'dai '.repeat(5000)}3m`,
    `thanh toan ${'quoc te '.repeat(5000)}cho den`,
    `gia ${'1 '.repeat(5000)}te`,
  ]) {
    const t0 = performance.now();
    classifySpecialXnk(adv, adv);
    routeCskh({ text: adv }, {});
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên router.js');
  }
});
