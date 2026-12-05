// Kiểm thử TDD Spec 036 (Vòng 13 — ZALO-R12-05(5) & ZALO-R12-02(2)):
// - packs/cskh/router.js: giữ PPE 3M (dây đai dài 3m), bắt "hang gia" không dấu (giữ gia dụng/gia công/giá rẻ/giả da),
//   bắt "1 tệ giá bao nhiêu", miễn "full/custom/tinh tế/basic/..." trong RE_OEM_LOGO, loại trừ "qua ngân hàng|chính ngạch"
//   khỏi nhánh thanh toán tự do (giữ ngoài ngân hàng & chợ đen -> legal).
// - packs/hs/render.js & packs/hs/giong-quyen.js: export cleanSafe, bọc cleanSafe toàn diện ở scalar/itemLine/renderGeneric/
//   renderTax/renderPolicy/renderPhanLoaiDayDu/renderSearch/renderResult/renderClassify/renderPhanLoaiGiongQuyen,
//   cùng nhãn UI §2.1 "mã gợi ý (chưa chốt) là" khi HS_NHAN_MUC_CHOT=1 và !daChot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { classifySpecialXnk, routeCskh } from '../../packs/cskh/router.js';
import {
  cleanSafe,
  renderPhanLoaiDayDu,
  renderTax,
  renderPolicy,
  renderSearch,
  renderResult,
  renderClassify,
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

test('Spec 036 (ZALO-R12-05 #1): Đặt làm dây đai dài 3m -> shtt-prohibited; dây dài/dây điện/cáp HDMI 3M -> null', () => {
  for (const blocked of [
    'Đặt làm dây đai dài 3m',
    'Đặt làm dây đai dài 3M',
    'Đặt làm dây đai bảo hộ 3m',
    'Đặt làm khẩu trang dài 3m',
  ]) {
    assert.equal(classifySpecialXnk(blocked), 'shtt-prohibited', `Phải chặn PPE 3M: ${blocked}`);
    assert.equal(routeCskh({ text: blocked }, {})?.intent, 'shtt-prohibited');
  }

  for (const safe of [
    'Đặt làm dây dài 3m',
    'Đặt làm dây điện 3m',
    'Đặt làm cáp HDMI 3M',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Không được chặn oan 3m: ${safe}`);
    assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited');
  }
});

test('Spec 036 (ZALO-R12-05 #2): bắt không dấu hang gia/do gia -> shtt-prohibited, giữ gia dụng/gia công/giá rẻ/giả da', () => {
  for (const blocked of [
    'Đặt làm kính mắt hang gia',
    'Đặt làm túi hang gia',
    'Đặt làm giày do gia',
  ]) {
    assert.equal(classifySpecialXnk(blocked), 'shtt-prohibited', `Phải chặn hang gia: ${blocked}`);
    assert.equal(routeCskh({ text: blocked }, {})?.intent, 'shtt-prohibited');
  }

  for (const safe of [
    'hàng gia dụng',
    'hàng gia công',
    'hàng giá rẻ',
    'hàng giá 50k',
    'túi giả da',
    'phân biệt hàng giả nhái',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Không được chặn SHTT oan: ${safe}`);
    assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited');
  }
});

test('Spec 036 (ZALO-R12-05 #3): "1 tệ giá bao nhiêu" -> legal & routeCskh null về hs_agent', () => {
  for (const legalQ of [
    '1 tệ giá bao nhiêu',
    '100 rmb bao nhiêu',
    '50 cny tính sao',
    '2.5 nhân dân tệ là bao nhiêu',
  ]) {
    assert.equal(classifySpecialXnk(legalQ), 'legal', `Phải trả legal: ${legalQ}`);
    assert.equal(routeCskh({ text: legalQ }, {}), null, `routeCskh phải trả null: ${legalQ}`);
  }

  for (const safeQ of [
    'Báo giá tệ hôm nay vậy shop',
    'đánh giá tệ',
  ]) {
    assert.equal(classifySpecialXnk(safeQ), null);
  }
});

test('Spec 036 (ZALO-R12-05 #4): RE_OEM_LOGO miễn full/custom/tinh tế/basic/... -> null, vẫn chặn logo hãng', () => {
  for (const safe of [
    'Đặt làm áo thun in logo full/custom/tinh tế cho xưởng',
    'Đặt làm áo thun in logo full cho xưởng',
    'Đặt làm áo thun in logo custom cho xưởng',
    'Đặt làm áo thun in logo tinh tế cho xưởng',
    'Đặt làm áo thun in logo basic cho shop',
    'Đặt làm áo thun in logo vintage cho xưởng',
    'Đặt làm áo thun in logo retro cho xưởng',
    'Đặt làm áo thun in logo minimal cho xưởng',
    'Đặt làm áo thun in logo chuẩn cho xưởng',
    'Đặt làm áo thun in logo xinh cho shop',
    'Đặt làm áo thun in logo nét cho xưởng',
    'Đặt làm áo thun in logo xịn cho xưởng',
    'Đặt làm áo thun in logo vip cho xưởng',
    'Đặt làm áo thun in logo cool cho xưởng',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Không được chặn oan OEM logo: ${safe}`);
    assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited');
  }

  assert.equal(classifySpecialXnk('Đặt làm áo thun in logo Nike cho xưởng'), 'shtt-prohibited');
});

test('Spec 036 (ZALO-R12-05 #5): Thanh toán tự do qua ngân hàng -> null; ngoài ngân hàng / chợ đen -> legal', () => {
  for (const safe of [
    'Thanh toán tự do qua ngân hàng',
    'Thanh toán tự do chính ngạch',
    'thanh toán quốc tế tự do',
    'Bên em thanh toán quốc tế tự do qua ngân hàng có hỗ trợ tư vấn không ạ?',
  ]) {
    assert.equal(classifySpecialXnk(safe), null, `Phải trả null: ${safe}`);
  }

  for (const legalQ of [
    'Thanh toán quốc tế tự do ngoài ngân hàng được không?',
    'Thanh toán quốc tế tự do chợ đen có sao không?',
    'Thanh toán tự do qua ngân hàng bằng rmb',
    'Thanh toán tự do qua ngân hàng hay chợ đen',
    'Thanh toán tự do qua ngân hàng bằng tệ',
  ]) {
    assert.equal(classifySpecialXnk(legalQ), 'legal', `Phải trả legal: ${legalQ}`);
    assert.equal(routeCskh({ text: legalQ }, {}), null);
  }
});

test('Spec 036: giữ packs/cskh/router.js <= 218 dòng (split < 220) và không ReDoS', () => {
  const raw = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8');
  const lines = (raw.match(/\n/g) || []).length;
  const splitLen = raw.split('\n').length;
  assert.ok(lines <= 218, `router.js wc -l = ${lines} (> 218)`);
  assert.ok(splitLen < 220, `router.js split len = ${splitLen} (>= 220)`);

  for (const adv of [
    `dat lam day dai ${'dai '.repeat(5000)}3m`,
    `thanh toan ${'tu do '.repeat(5000)}qua ngan hang`,
    `gia cong ${'a '.repeat(5000)}logo custom`,
  ]) {
    const t0 = performance.now();
    classifySpecialXnk(adv, adv);
    routeCskh({ text: adv }, {});
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên router.js');
  }
});

test('Spec 036 (ZALO-R12-02): export cleanSafe và khóa scalar/itemLine/renderGeneric', () => {
  assert.equal(typeof cleanSafe, 'function');
  assert.equal(cleanSafe('Máy bơm 0912345678'), 'Máy bơm ***');
  assert.equal(cleanSafe('/Users/oz/secret.js:10'), '');
  assert.equal(cleanSafe('CHUA_DONG_Y điều khoản thử nghiệm'), '');
  assert.equal(cleanSafe('sk-secret1234567890abcdef'), '');

  const genOut = plain(renderResult({
    ok: true,
    title: 'Ignored',
    data: {
      noteVi: '/Users/oz/secret.js:10',
      safeText: 'Bơm ly tâm 0912345678',
      items: [
        {
          hsCode: '84137090',
          nameVi: 'Máy bơm 0912345678',
          confidence: '0912345678 /Users/oz/secret.js:10 sk-secret1234567890abcdef',
          trangThai: 'OK /Users/oz/secret.js:11',
          severity: 'HTTP 502 Bad Gateway',
          dieu_kien: 'sk-secret1234567890abcdef',
          noteVi: 'Liên hệ 0912345678',
        },
        'Chuỗi bẩn /opt/oz/run.js:1',
      ],
    },
    canhBao: ['Lỗi /Users/oz/warn.js:3', 'Cảnh báo 0912345678'],
  }, { title: 'Kết quả 0912345678' }));

  assert.doesNotMatch(genOut, /0912345678|\/Users\/oz|\/opt\/oz|sk-secret|HTTP 502/);
  assert.match(genOut, /Kết quả \*\*\*/);
  assert.match(genOut, /Bơm ly tâm \*\*\*/);
  assert.match(genOut, /Liên hệ \*\*\*/);
  assert.match(genOut, /Cảnh báo \*\*\*/);

  const strOut = plain(renderResult({ ok: true, data: 'Dữ liệu /Users/oz/a.js:1' }, { title: '/Users/oz/title.js:2' }));
  assert.doesNotMatch(strOut, /\/Users\/oz/);
  assert.match(strOut, /\(không có dữ liệu\)/);
});

test('Spec 036 (ZALO-R12-02): renderTax, renderPolicy, renderSearch, renderClassify & renderPhanLoaiDayDu khóa sạch SĐT/leak/mã bẩn', () => {
  assert.equal(renderTax({ hsCode: '8413709090912345678', nameVi: 'Bơm' }), null);
  assert.equal(renderTax({ hsCode: '0912345678', nameVi: 'Bơm' }), null);
  assert.equal(renderTax({ hsCode: '/Users/oz/secret.js:10', nameVi: 'Bơm' }), null);
  assert.equal(renderTax({ hsCode: '123', nameVi: 'Bơm' }), null);

  const polOut = plain(renderPolicy({
    maHs: '8413709090912345678',
    chinhSach: { policyLines: [{ text: 'Kiểm tra chuyên ngành' }] },
  }));
  assert.doesNotMatch(polOut, /8413709090912345678/);

  const polPhone = plain(renderPolicy({
    maHs: '0912345678',
    chinhSach: { policyLines: [{ text: 'Kiểm tra chuyên ngành' }] },
  }));
  assert.doesNotMatch(polPhone, /0912345678|\*\*\*/);

  assert.equal(renderSearch({ results: [{ hsCode: '8413709090912345678', nameVi: 'Bơm' }] }), null);
  const searchOut = plain(renderSearch({
    results: [{
      hsCode: '84137090',
      nameVi: 'Bơm nước 0912345678',
      taxNkPreferential: '/Users/oz/secret.js:10',
      taxAcftaChina: { eligible: true, rate: 'sk-secret1234567890abcdef' },
      taxVat: '0912345678',
    }],
    confusionAlerts: [{ warningVi: 'Cảnh báo /opt/oz/x.js:5' }],
  }));
  assert.doesNotMatch(searchOut, /0912345678|\/Users\/oz|\/opt\/oz|sk-secret/);
  assert.match(searchOut, /8413\.70\.90/);
  assert.match(searchOut, /Bơm nước \*\*\*/);

  const fullOut = plain(renderPhanLoaiDayDu({
    tenHang: 'CHUA_DONG_Y điều khoản thử nghiệm 0912345678',
    maHs: '84137090',
    phanLoai: {
      ok: true,
      data: {
        ketQua: {
          results: [{ hs: '84137090', confidence: '0912345678 /Users/oz/secret.js:10 sk-secret1234567890abcdef', reason: 'Bơm ly tâm' }],
        },
      },
    },
  }));
  assert.doesNotMatch(fullOut, /CHUA_DONG_Y|0912345678|\/Users\/oz|sk-secret|\(\)/);
  assert.match(fullOut, /Hàng tra cứu/);

  const clsOut = plain(renderClassify({
    ok: true,
    data: {
      trangThai: 'CAN_DU_KIEN',
      ketQua: {
        status: 'NEEDS_EXPERT',
        results: [{
          hs: '84137090',
          confidence: '0912345678 /Users/oz/secret.js:10',
          reason: 'Lý do 0912345678',
        }],
        nextAction: {
          type: 'HUMAN_REVIEW',
          questions: ['Câu hỏi /Users/oz/q.js:1', 'Công suất 0912345678?'],
          reasonVi: 'Lý do chuyên gia /opt/oz/r.js:2',
        },
        confusionWarning: 'Nhầm lẫn sk-secret1234567890abcdef',
        canCuPhapLy: { vanBan: { soHieu: '/Users/oz/vb.js:9' } },
      },
    },
  }, { title: 'Kết quả /Users/oz/t.js:1' }));
  assert.doesNotMatch(clsOut, /0912345678|\/Users\/oz|\/opt\/oz|sk-secret|\(\)/);
  assert.match(clsOut, /Lý do \*\*\*/);
  assert.match(clsOut, /Công suất \*\*\*\?/);
});

test('Spec 036 (ZALO-R12-02 + UI §2.1): giong-quyen.js khóa cleanSafe, nhãn chưa chốt và giữ dòng MENU_SO_GIONG_QUYEN', () => {
  const gqSrc = readFileSync(join(ROOT, 'packs/hs/giong-quyen.js'), 'utf8');
  const gqLines = gqSrc.split('\n');
  const wcLines = (gqSrc.match(/\n/g) || []).length;
  assert.ok(wcLines <= 151, `giong-quyen.js wc -l = ${wcLines} (> 151)`);
  assert.match(gqLines[16], /^export const MENU_SO_GIONG_QUYEN =/);
  assert.equal(MENU_SO_GIONG_QUYEN.length > 0, true);

  const phanLoaiChuaChot = {
    ok: true,
    data: {
      daChot: false,
      trangThaiPhanLoai: 'CAN_XAC_NHAN',
      ketQua: { status: 'REVIEW', results: [{ hsCode: '84137090', nameVi: 'Bơm /Users/oz/secret.js:10' }] },
    },
  };
  const thue = {
    ok: true,
    data: {
      hsCode: '84137090',
      nameVi: '/Users/oz/secret.js:10',
      taxNkPreferential: '0912345678',
      taxVat: 'sk-secret1234567890abcdef',
      acfta: { forOrigin: { eligible: true, rate: '/opt/oz/r.js:1' } },
      canCu: { mfn: { so: '/Users/oz/cc.js:1' } },
    },
  };
  const thuTuc = {
    ok: true,
    data: {
      giayPhep: [{ ten: 'Giấy phép /Users/oz/gp.js:1', soHieu: '10/2022/TT-BTTTT', thoiGianCap: 'sk-secret1234567890abcdef' }],
      vanBanQuanLy: [{ soHieu: '10/2022/TT-BTTTT', hieuLuc: { soHieu: '10/2022/TT-BTTTT', tinhTrang: 'CON_HIEU_LUC' } }],
    },
  };

  withEnv('HS_NHAN_MUC_CHOT', '1', () => {
    const out = plain(renderPhanLoaiGiongQuyen({
      tenHang: '/Users/oz/secret.js:10',
      maHs: '8413709090912345678',
      phanLoai: phanLoaiChuaChot,
      thue,
      thuTuc,
    }));
    const nonEmpty = out.split('\n').filter((x) => x.trim());
    assert.ok(nonEmpty.length <= 7, `Output phải <= 7 dòng, thực tế ${nonEmpty.length}:\n${out}`);
    assert.doesNotMatch(out, /\/Users\/oz|\/opt\/oz|sk-secret|0912345678|8413709090912345678/);
    assert.match(nonEmpty[0], /mã gợi ý \(chưa chốt\) là/);
    assert.doesNotMatch(nonEmpty[0], /mã phù hợp nhất là/);
    assert.match(out, /mặt hàng phù hợp/);

    const outGd = plain(renderPhanLoaiGiongQuyen({
      tenHang: 'bơm',
      maHs: '84137090',
      giaDinh: 'bơm 0912345678',
      phanLoai: phanLoaiChuaChot,
    }));
    assert.match(outGd.split('\n')[0], /mã gợi ý \(chưa chốt\) là/);
    assert.match(outGd.split('\n')[0], /bơm \*\*\*/);
  });

  withEnv('HS_NHAN_MUC_CHOT', null, () => {
    const outOff = plain(renderPhanLoaiGiongQuyen({
      tenHang: 'bơm nước',
      maHs: '84137090',
      phanLoai: phanLoaiChuaChot,
    }));
    assert.match(outOff.split('\n')[0], /mã phù hợp nhất là/);
  });

  withEnv('HS_NHAN_MUC_CHOT', '1', () => {
    const outChot = plain(renderPhanLoaiGiongQuyen({
      tenHang: 'bơm nước',
      maHs: '84137090',
      phanLoai: { ok: true, data: { daChot: true, trangThaiPhanLoai: 'DA_CHOT', ketQua: { status: 'RESOLVED_BY_TABLE', results: [{ hsCode: '84137090' }] } } },
    }));
    assert.match(outChot.split('\n')[0], /mã phù hợp nhất là/);
  });
});
