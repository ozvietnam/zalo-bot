import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redact, redactSecrets, redactIdentity, findLeak } from '../../core/redact.js';

test('redact: che Bearer, token bot trong URL, chuỗi dài', () => {
  assert.equal(redact('Authorization: Bearer abcDEF123456789012345678901234567890'), 'Authorization: Bearer ***');
  assert.match(redact('https://bot-api.zaloplatforms.com/bot1234:AAbbCC-dd/sendMessage'), /bot\*\*\*\/sendMessage/);
  assert.equal(redact('key=' + 'a1b2c3d4'.repeat(5)), 'key=***');
  assert.equal(redact('Dạ mã 8413.70.90, thuế 0%'), 'Dạ mã 8413.70.90, thuế 0%');
  assert.equal(redact(undefined), '');
});

test('findLeak: path, stack, secret, banned, sạch', () => {
  assert.equal(findLeak('xem @/home/oz/.hermes/cache/scratch/a.txt'), 'path');
  assert.equal(findLeak('file ở /opt/app/x'), 'path');
  assert.equal(findLeak('file C:\\Users\\a\\b.txt'), 'path');
  assert.equal(findLeak('at handle (/app/core/engine.js:12:5)'), 'stack');
  assert.equal(findLeak('Authorization: Bearer abc'), 'secret');
  assert.equal(findLeak('khoá ' + 'f0'.repeat(16)), 'secret');
  assert.equal(findLeak('Dạ mã 8413.70.90, thuế 0%'), null);
  assert.equal(findLeak('gọi 0985559918', [/0985\D?559\D?918/]), 'banned');
  assert.equal(findLeak('gọi 0911', [/0985\D?559\D?918/]), null);
  assert.equal(findLeak(''), null);
});

test('findLeak: URL không phải bí mật; token thật thì có', () => {
  const urls = [
    'Xem https://uythacnhapkhau.com/huong-dan-nhap-khau-hang-tu-trung-quoc-ve-viet-nam',
    'https://thutucxuatnhapkhau.com/thu-tuc-hai-quan-nhap-khau-hang-hoa/',
    'Link s.click.taobao.com/t?e=m%3D2%26s%3DabcdefghijklmnopqrstuvwxyzABCDEF123456',
    'ảnh https://img.alicdn.com/imgextra/i1/2200123456789/O1CN01abcdefghijklmnopqrstuvwxyz1234_!!2200123456789-0-scm.jpg',
    'ảnh gw.alicdn.com/imgextra/i1/2200123456789/O1CN01abcdefghijklmnopqrstuvwxyz1234_!!22.jpg',
  ];
  for (const u of urls) assert.equal(findLeak(u), null, u);
  assert.equal(findLeak('token EAAG' + 'x9'.repeat(18)), 'secret');
  assert.equal(findLeak('khoá ' + 'a1b2c3d4'.repeat(5)), 'secret');
  assert.equal(findLeak('sk-' + 'abcDEF12'.repeat(3)), 'secret');
  assert.equal(findLeak('bot123456:AAbbCC-dd'), 'secret');
  assert.equal(findLeak('f'.repeat(40)), null); // thiếu chữ số
  assert.equal(redact('xem https://uythacnhapkhau.com/huong-dan-nhap-khau-hang-tu-trung-quoc-ve-viet-nam'),
    'xem https://uythacnhapkhau.com/huong-dan-nhap-khau-hang-tu-trung-quoc-ve-viet-nam');
});

test('findLeak: "at hh:mm:ss" không phải stack', () => {
  assert.equal(findLeak('Hẹn anh at 9:30:00 nhé'), null);
  assert.equal(findLeak('at Object.run (/app/x.js:1:2)'), 'stack');
  assert.equal(findLeak('boom at /app/core/x.mjs:10:3'), 'stack');
});

test('ZALO-R2-05: redact & findLeak chặn đủ STK, MST có từ nối, CCCD liền/cách, email/path và URL #fragment', () => {
  const cases = [
    ['tài khoản 19035566778899', 'pii'],
    ['19035566778899 Vietcombank', 'pii'],
    ['tài khoản ngân hàng ACB 19035566778899', 'pii'],
    ['MST công ty 3701234567', 'pii'],
    ['CCCD: 001 090 123 456', 'pii'],
    ['001 090 123 456', 'pii'],
    ['khach@example.com/test', 'pii'],
    ['https://example.com/#access_token=abcDEF1234567890', 'secret'],
  ];
  for (const [sample, kind] of cases) {
    assert.equal(findLeak(sample), kind, `findLeak phải bắt ${kind} cho "${sample}"`);
    const cleaned = redact(sample);
    assert.equal(findLeak(cleaned), null, `sau redact "${sample}" -> "${cleaned}" phải sạch leak`);
  }
  assert.equal(redact('khach@example.com/test'), '[EMAIL]/test');
  assert.equal(redact('https://example.com/#access_token=abcDEF1234567890'), 'https://example.com/#access_token=***');
});

test('ZALO-R2-05: không chặn nhầm UUID, mã HS, ngày tháng, tiền có đơn vị và hotline OZ', () => {
  const safe = [
    '11111111-2222-4333-8444-555555555555',
    'Kết quả lượt 550e8400-e29b-41d4-a716-446655440000 cho mã 8413.70.90',
    'Giá 050.000.000.000 đ, cân nặng 050 000 000 000 kg, hạn 31/12/2026',
    'Liên hệ hotline OZ 0972 433 318 ạ',
    'https://img.vietqr.io/image/970422-OZPAY-compact2.png?amount=500000&addInfo=OZ1',
  ];
  for (const s of safe) {
    assert.equal(findLeak(s), null, `không được báo leak cho "${s}"`);
  }
  assert.equal(redact('lượt 11111111-2222-4333-8444-555555555555'), 'lượt 11111111-2222-4333-8444-555555555555');
});

test('ZALO-R2-06: redactIdentity hỗ trợ preserveCustomsDoc và maskSpacedOnly', () => {
  assert.equal(
    redactIdentity('tờ khai tk 105234567890 | CCCD: 001090123456 | khach@example.com/test', { preserveCustomsDoc: true, maskSpacedOnly: false }),
    'tờ khai tk 105234567890 | CCCD: *** | [EMAIL]/test',
  );
  assert.equal(
    redactIdentity('STK 123456789012 | CCCD: 001090123456 | 001 090 123 456', { preserveCustomsDoc: true, maskSpacedOnly: true }),
    'STK 123456789012 | CCCD: *** | ***',
  );
});

test('ZALO-R3-03: chặn đường vòng URL/query/fragment, CMND 9 số, MST kèm tên công ty/dãn nhóm, /Users/, token gạch ngang và STK ngoặc', () => {
  const xoxb = ['xoxb', '1234567890', 'abcdefghij'].join('-');
  const ghp = ['ghp_', 'AbcDef123456'.repeat(2)].join('');
  const glpat = ['glpat', 'abcDEF123456_xyz'].join('-');
  const cccd = ['079', '090', '001234'].join('');

  const piiCases = [
    ['site.com,email:khach@oz.vn', 'site.com,email:[EMAIL]'],
    ['site.com;email:khach@oz.vn', 'site.com;email:[EMAIL]'],
    ['https://site.com/p,email:khach@oz.vn', 'https://site.com/p,email:[EMAIL]'],
    ['https://a.com/?email=khach@oz.vn', 'https://a.com/?email=[EMAIL]'],
    ['https://a.com/#email=khach@oz.vn', 'https://a.com/#email=[EMAIL]'],
    [`https://a.com/?cccd=${cccd}`, 'https://a.com/?cccd=***'],
    [`1688.com/${cccd}`, '1688.com/***'],
    [`https://1688.com/${cccd}`, 'https://1688.com/***'],
    ['CMND của anh 024123456', 'CMND của anh ***'],
    ['MST công ty ABC 3701234567', 'MST: ***'],
    ['MST: 010 123 4567', 'MST: ***'],
    ['MST: 3701 234 567', 'MST: ***'],
    ['19035566778899 (Vietcombank)', '*** (Vietcombank)'],
    ['19035566778899 tại VCB', '*** tại VCB'],
  ];
  for (const [raw, expected] of piiCases) {
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt pii: ${raw}`);
    assert.equal(redact(raw), expected, `redact sai: ${raw}`);
    assert.equal(findLeak(redact(raw)), null, `sau redact phải sạch: ${raw}`);
  }

  const secretCases = [
    ['https://a.com/cb?client_secret=sec123&password=pw123&pwd=x', 'https://a.com/cb?client_secret=***&password=***&pwd=***'],
    ['https://a.com/#passwd=pw999', 'https://a.com/#passwd=***'],
    [`tok ${xoxb}`, 'tok ***'],
    [`tok ${ghp}`, 'tok ***'],
    [`tok ${glpat}`, 'tok ***'],
  ];
  for (const [raw, expected] of secretCases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt secret: ${raw}`);
    assert.equal(redact(raw), expected, `redact sai: ${raw}`);
    assert.equal(findLeak(redact(raw)), null, `sau redact phải sạch: ${raw}`);
  }

  for (const p of ['/Users/oz/secret.env', '/home/oz/a.txt', '/opt/app/x', 'C:\\Users\\a\\b.txt']) {
    assert.equal(findLeak(`file ${p}`), 'path');
    assert.equal(redactSecrets(`file ${p}`), 'file ***');
    assert.equal(findLeak(redact(`file ${p}`)), null);
  }

  const safe = [
    `https://detail.1688.com/offer/${cccd}`,
    `https://img.alicdn.com/imgextra/i1/${cccd}/O1CN01.jpg`,
    'https://uythacnhapkhau.com/huong-dan-nhap-khau-2026',
    'https://uythacnhapkhau.com/Users/huong-dan',
    'MST công ty 8413.70.90.90',
    'MST công ty giá 010 123 4567 đ',
    'MST chưa có, mã HS 8413709090',
  ];
  for (const s of safe) {
    assert.equal(findLeak(s), null, `không được bắt nhầm: ${s}`);
    assert.equal(redact(s), s, `không được sửa nhầm: ${s}`);
  }
});

test('ZALO-R4-03 & R4-06 #3: chặn JSON cmnd, MST 7–12 từ xen, URL ;secret=, domain lạ và chuyển NH/khoản', () => {
  const cccd = ['079', '090', '001234'].join('');
  const stkA = ['1234', '5678', '9012', '34'].join('');
  const stkB = ['1903', '5566', '7788', '99'].join('');
  const secVal = ['mytop', 'secret', '123456'].join('');

  const piiCases = [
    ['{"cmnd": "024123456"}', '{"cmnd": "***"}'],
    ['{"cmnd":"024123456"}', '{"cmnd":"***"}'],
    ["{'cccd': '001090123456'}", "{'cccd': '***'}"],
    ['{"cmnd": 024123456}', '{"cmnd": ***}'],
    ['Mã số thuế công ty TNHH ABC XNK Việt Nam 3701234567', 'Mã số thuế: ***'],
    ['MST công ty cổ phần xuất nhập khẩu dịch vụ tổng hợp ABC 0101234567', 'MST: ***'],
    [`chuyển qua NH ${stkA} nhé`, 'chuyển qua NH *** nhé'],
    [`chuyển khoản ${stkB}`, 'chuyển khoản ***'],
    [`https://evil.com/item/${cccd}`, 'https://evil.com/item/***'],
    [`https://evil1688.com/offer/${cccd}`, 'https://evil1688.com/offer/***'],
    [`https://1688.com.evil.com/product/${cccd}`, 'https://1688.com.evil.com/product/***'],
    [`https://evil.com/1688.com/offer/${cccd}`, 'https://evil.com/1688.com/offer/***'],
    [`https://1688.com@evil.com/offer/${cccd}`, 'https://[EMAIL]/offer/***'],
  ];
  for (const [raw, expected] of piiCases) {
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt pii: ${raw}`);
    assert.equal(redact(raw), expected, `redact sai: ${raw}`);
    assert.equal(findLeak(redact(raw)), null, `sau redact phải sạch: ${raw}`);
  }

  const semiUrl = `https://example.com/a;secret=${secVal}`;
  assert.equal(findLeak(semiUrl), 'secret');
  assert.equal(redactSecrets(semiUrl), 'https://example.com/a;secret=***');
  assert.equal(redact(semiUrl), 'https://example.com/a;secret=***');
  assert.equal(findLeak(redact(semiUrl)), null);

  assert.equal(findLeak('site.com;email:khach@oz.vn'), 'pii');
  assert.equal(redact('site.com;email:khach@oz.vn'), 'site.com;email:[EMAIL]');

  const safe = [
    `https://detail.1688.com/offer/${cccd}`,
    `https://img.alicdn.com/imgextra/i1/${cccd}/O1CN01.jpg`,
    `https://item.taobao.com/item/${cccd}`,
    `https://detail.tmall.com/item/${cccd}`,
    `https://www.alibaba.com/product/${cccd}`,
    '{"hs": "84137090"}',
    '{"cmnd": "8413.70.90"}',
    'cmnd chưa có, mã HS 8413.70.90.90',
    'MST công ty chưa có mã HS 8413709090',
  ];
  for (const s of safe) {
    assert.equal(findLeak(s), null, `không được bắt nhầm: ${s}`);
    assert.equal(redact(s), s, `không được sửa nhầm: ${s}`);
  }
});
