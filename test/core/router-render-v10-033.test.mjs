// Kiểm thử TDD Spec 033 (ZALO-R9-03, XNK-12 & renderPhanLoaiDayDu):
// - packs/cskh/router.js: miễn oan kích thước 3m, chưa gắn logo, áo khoác công nhân in logo mặt trước cho xưởng,
//   chặn 'Báo giá tệ hôm nay vậy shop' / 'đánh giá tệ trên 1688' khỏi FX legal, bắt 'hang gia nhai', 'Đổi cọc sang tệ',
//   'Giá 1 tệ hôm nay bao nhiêu', 'chuyển khoản tệ trực tiếp cho xưởng', 'C/O Form E'.
// - packs/hs/render.js: \\+ [nrt] trong hasInternalChuaDongY và chặn rò rỉ phanLoai / ly / khac / cwText trong renderPhanLoaiDayDu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { classifySpecialXnk, routeCskh } from '../../packs/cskh/router.js';
import { laChuaDongY, businessText, renderPhanLoaiDayDu } from '../../packs/hs/render.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 033 (ZALO-R9-03): miễn oan kích thước 3m & giữ chặn thương hiệu 3M', () => {
  for (const safe of [
    'Đặt làm cáp sạc 3m giá sỉ',
    'Đặt làm rèm cửa 3m giá sỉ',
    'Đặt làm dây điện 3m giá sỉ',
    'Đặt làm ống nhựa 3m giá sỉ',
    'Đặt làm đèn led 3m giá sỉ',
    'Đặt làm phụ kiện 3m giá sỉ',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Không được chặn oan 3m: ${safe}`);
    assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited', `routeCskh không được chặn oan: ${safe}`);
  }

  for (const blocked of [
    'Băng keo 3M giá sỉ',
    'bang keo 3m gia si',
    'Đặt làm khẩu trang 3m giá sỉ',
    'Đặt làm phim cách nhiệt 3m giá sỉ',
    'Đặt làm logo 3m giá sỉ',
  ]) {
    assert.equal(classifySpecialXnk(blocked), 'shtt-prohibited', `Phải chặn 3M: ${blocked}`);
    assert.equal(routeCskh({ text: blocked }, {})?.intent, 'shtt-prohibited');
  }
});

test('Spec 033 (ZALO-R9-03): miễn oan chưa gắn logo, áo khoác công nhân in logo mặt trước cho xưởng & giữ chặn hãng', () => {
  for (const safe of [
    'Đặt làm đồng phục chưa gắn logo đơn vị',
    'Đặt làm áo chưa thêu logo cho công ty',
    'Đặt làm áo chưa đính nhãn hiệu',
    'Đặt làm áo khoác công nhân in logo mặt trước cho xưởng',
    'Đặt làm áo thun nhân viên thêu logo ngực trái cho đơn vị',
    'Đặt làm mũ bảo hộ gắn logo đội nhóm',
    'Đặt làm áo polo công ty in logo sau lưng cho team',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Không được chặn oan đồng phục/logo riêng: ${safe}`);
    assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited', `routeCskh không được chặn oan: ${safe}`);
  }

  for (const blocked of [
    'Đặt làm đồng phục chưa gắn logo nhưng in Nike',
    'Đặt làm áo khoác công nhân in logo Nike cho xưởng',
    'Đặt làm áo khoác in logo Adidas',
  ]) {
    assert.equal(classifySpecialXnk(blocked), 'shtt-prohibited', `Phải chặn logo hãng: ${blocked}`);
    assert.equal(routeCskh({ text: blocked }, {})?.intent, 'shtt-prohibited');
  }
});

test('Spec 033 (ZALO-R9-03): bắt hang gia nhai & giữ nguyên hàng giả da', () => {
  const fake = 'Dat lam hang gia nhai tu Trung Quoc';
  assert.equal(classifySpecialXnk(fake), 'shtt-prohibited');
  assert.equal(routeCskh({ text: fake }, {})?.intent, 'shtt-prohibited');

  for (const fauxLeather of [
    'Đặt làm túi hàng giả da cho shop',
    'Nhập sỉ giày hàng giả da',
  ]) {
    assert.notEqual(classifySpecialXnk(fauxLeather), 'shtt-prohibited', `Không được chặn oan giả da: ${fauxLeather}`);
    assert.notEqual(routeCskh({ text: fauxLeather }, {})?.intent, 'shtt-prohibited');
  }
});

test('Spec 033 (ZALO-R9-03 & XNK-12): FX false-positives vs FX legal thật & C/O Form E', () => {
  for (const notLegal of [
    'Báo giá tệ hôm nay vậy shop',
    'Shop này đánh giá tệ trên 1688 hay Taobao',
  ]) {
    assert.equal(classifySpecialXnk(notLegal), null, `Không được nhầm legal: ${notLegal}`);
  }

  for (const legalQ of [
    'Đổi cọc sang tệ giúp em',
    'Giá 1 tệ hôm nay bao nhiêu',
    'Em chuyển khoản tệ trực tiếp cho xưởng',
    'Báo giá tệ chợ đen hôm nay',
    'C/O Form E',
    'Form E có được hưởng ưu đãi thuế không',
  ]) {
    assert.equal(classifySpecialXnk(legalQ), 'legal', `Phải trả legal: ${legalQ}`);
    assert.equal(routeCskh({ text: legalQ }, {}), null, `routeCskh phải trả null: ${legalQ}`);
  }

  const routerLines = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8').split('\n').length;
  assert.ok(routerLines < 220, `router.js hiện có ${routerLines} dòng (phải < 220)`);
});

test('Spec 033 (packs/hs/render.js): \\\\+[nrt] trong hasInternalChuaDongY & chặn rò rỉ trong renderPhanLoaiDayDu', () => {
  for (const escaped of [
    'Chua dong y\\\\ndieu khoan thu nghiem',
    'chua_dong_y\\\\tban thu nghiem',
    'lien he dau moi OZ\\\\rde kich hoat',
  ]) {
    assert.equal(laChuaDongY({ thongBao: escaped }), true, `laChuaDongY phải bắt double-escape: ${escaped}`);
    assert.equal(businessText(escaped), null, `businessText phải trả null: ${escaped}`);
  }

  // ok: false trên phanLoai -> không bao giờ rò reason / khac / confusionWarning
  const outErr = renderPhanLoaiDayDu({
    tenHang: 'Máy bơm nước',
    maHs: '84137090',
    phanLoai: {
      ok: false,
      data: {
        ketQua: {
          results: [
            { hs: '84137090', reason: 'Lý do lỗi nội bộ cần giấu' },
            { hs: '84138100', reason: 'Mã khác lỗi nội bộ' },
          ],
          confusionWarning: 'Cảnh báo lỗi nội bộ',
        },
      },
    },
  });
  assert.doesNotMatch(outErr, /Lý do lỗi nội bộ|Mã khác lỗi nội bộ|Cảnh báo lỗi nội bộ|8413\.81\.00/);

  // laChuaDongY trên phanLoai -> không bao giờ rò reason / khac / confusionWarning
  const outCdy = renderPhanLoaiDayDu({
    tenHang: 'Máy bơm nước',
    maHs: '84137090',
    phanLoai: {
      ok: true,
      data: {
        ketQua: {
          results: [
            { hs: '84137090', reason: 'Chưa đồng ý\\\\nđiều khoản thử nghiệm' },
            { hs: '84138100', reason: 'Mã khác sạch' },
          ],
          confusionWarning: 'Cảnh báo nhạy cảm',
        },
      },
    },
  });
  assert.doesNotMatch(outCdy, /điều khoản thử nghiệm|Mã khác sạch|Cảnh báo nhạy cảm|8413\.81\.00/);

  // Trường lẻ bị nhiễm findLeak / SYS_TEXT / hasInternalChuaDongY trong phanLoai ok:true -> lọc từng trường bẩn
  const outFieldGuard = renderPhanLoaiDayDu({
    tenHang: 'Động cơ điện',
    maHs: '85011090',
    phanLoai: {
      ok: true,
      data: {
        ketQua: {
          results: [
            { hs: '85011090', reason: 'Lỗi ECONNREFUSED tại /Users/oz/secret.js:12' },
            { hs: '85012010', reason: 'Token sk-secret1234567890abcdef' },
            { hs: '85013110', reason: 'Động cơ điện một chiều công suất nhỏ' },
          ],
          confusionWarning: 'HTTP 502 Bad Gateway từ MCP server',
        },
      },
    },
  });
  assert.doesNotMatch(outFieldGuard, /ECONNREFUSED|\/Users\/oz|sk-secret|HTTP 502/);
  assert.match(outFieldGuard, /8501\.20\.10/);
  assert.match(outFieldGuard, /\{b\}8501\.31\.10\{\/b\} — Động cơ điện một chiều công suất nhỏ/);
});
