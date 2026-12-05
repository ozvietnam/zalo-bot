// Kiểm thử TDD Spec 027 (ZALO-R7-03): bearer /i, double-encoded & query params mới, JSON \n CCCD/Passport, STK chữ+số, cố định 11 số 840/0084, máy lẻ ngoặc/chấm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, findLeak } from '../../core/redact.js';
import { cheSdt as cheSdtSanitizer, cheSoTaiKhoan } from '../../core/sanitizer.js';
import { normPhoneDigits, cheSdt } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('ZALO-R7-03 (redact): bearer /i, double-encoded query, params nhạy cảm mới & JSON xuống dòng CCCD/Passport', () => {
  assert.equal(findLeak('authorization: bearer mytoken123'), 'secret');
  const bearerOut = redact('authorization: bearer mytoken123');
  assert.equal(bearerOut, 'authorization: Bearer ***');
  assert.equal(bearerOut.includes('mytoken123'), false);

  const secretCases = [
    ['https://example.com/?token%253dmysecret123456', 'mysecret123456'],
    ['https://example.com/a%253bsecret%253dmytopsecret123%2526ok=1', 'mytopsecret123'],
    ['https://example.com/a?x-api-key=mykey123456', 'mykey123456'],
    ['https://example.com/a?apikey=mykey123456', 'mykey123456'],
    ['https://example.com/a?x-auth-token=xauth123456', 'xauth123456'],
    ['https://example.com/a?session=sess123456789', 'sess123456789'],
    ['https://example.com/a?session_token=stok123456&session_key=skey123456', 'stok123456'],
    ['https://example.com/a?cookie=sid123456789', 'sid123456789'],
    ['https://example.com/a?sid=sidval123456&connect.sid=csid123456', 'csid123456'],
    ['https://example.com/a?jwt=jwtval123456&auth=authval123456', 'jwtval123456'],
  ];

  for (const [input, token] of secretCases) {
    assert.equal(findLeak(input), 'secret', `findLeak phải bắt secret: ${input}`);
    const out = redact(input);
    assert.equal(out.includes(token), false, `redact còn sót "${token}" trong: ${out}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
  }

  assert.equal(
    redact('https://example.com/?token%253dmysecret123456%2526next=1'),
    'https://example.com/?token%253d***%2526next=1',
  );

  const piiCases = [
    ['{\n  "cccd"\n  :\n  "123456789"\n}', '123456789'],
    ['{\n  "passport"\n  :\n  "C1234567"\n}', 'C1234567'],
  ];

  for (const [input, token] of piiCases) {
    assert.equal(findLeak(input), 'pii', `findLeak phải bắt pii: ${input}`);
    const out = redact(input);
    assert.equal(out.includes(token), false, `redact còn sót "${token}" trong: ${out}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
  }
});

test('ZALO-R7-03 (sanitizer): STK tiền tố chữ cái, giữ nguyên tk/nh & mã chuẩn, che cố định 13/14 số', () => {
  for (const [input, token] of [
    ['TPBank A01234567', 'A01234567'],
    ['STK VC12345678', 'VC12345678'],
    ['STK: VC 12345678', '12345678'],
    ['VC12345678 TPBank', 'VC12345678'],
  ]) {
    assert.equal(findLeak(input), 'pii', `findLeak phải bắt STK: ${input}`);
    const masked = cheSoTaiKhoan(input);
    assert.equal(masked.includes(token), false, `cheSoTaiKhoan còn sót "${token}" trong: ${masked}`);
    const out = redact(input);
    assert.equal(out.includes(token), false, `redact còn sót "${token}" trong: ${out}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
  }

  for (const safe of [
    'tk A01234567',
    'nh VC12345678',
    'tk VC123456789',
    'TPBank UN3480',
    'STK UN123456',
    'TPBank ISO 123456',
    'TPBank QCVN 123456',
    'STK TT 123456',
    'TPBank TT123456',
  ]) {
    assert.equal(cheSoTaiKhoan(safe), safe, `không được che nhầm: ${safe}`);
    assert.equal(findLeak(safe), null, `không được báo leak: ${safe}`);
  }

  assert.equal(cheSdtSanitizer('Hotline +84 (0) 24 3825 1234'), 'Hotline ***');
  assert.equal(cheSdtSanitizer('Hotline 0084 24 3825 1234'), 'Hotline ***');
});

test('ZALO-R7-03 (sdt & customers): normPhoneDigits, cheSdt & extractPhone với máy lẻ ngoặc/chấm và cố định 11 số quốc tế', () => {
  assert.equal(normPhoneDigits('0911 222 333 nhánh 2.'), '0911222333');
  assert.equal(normPhoneDigits('0911 222 333 (ext 102)'), '0911222333');
  assert.equal(normPhoneDigits('0911 222 333 (máy lẻ 2)'), '0911222333');
  assert.equal(normPhoneDigits('0911 222 333 #12'), '0911222333');
  assert.equal(normPhoneDigits('+84 (0) 24 3825 1234'), '02438251234');
  assert.equal(normPhoneDigits('84 024 3825 1234'), '02438251234');
  assert.equal(normPhoneDigits('0084 24 3825 1234'), '02438251234');
  assert.equal(normPhoneDigits('84 24 3825 1234'), '02438251234');

  assert.equal(cheSdt('Hotline +84 (0) 24 3825 1234'), 'Hotline ***');
  assert.equal(cheSdt('Hotline 0084 24 3825 1234'), 'Hotline ***');
  assert.equal(cheSdt('0084 912 345 678 (1)'), '*** (1)');

  assert.equal(
    cheSdt('Hotline 0911 222 333 (ext 102)', { allowPhones: ['0911 222 333'] }),
    'Hotline 0911 222 333 (ext 102)',
  );
  assert.equal(
    cheSdt('Hotline 0911 222 333 (máy lẻ 2)', { allowPhones: ['0911 222 333'] }),
    'Hotline 0911 222 333 (máy lẻ 2)',
  );
  assert.equal(
    cheSdt('Hotline 0911 222 333 (ext 102)', { allowPhones: ['0911 222 333 (ext 102)'] }),
    'Hotline 0911 222 333 (ext 102)',
  );
  assert.equal(
    cheSdt('Hotline 0911 222 333 nhánh 2.', { allowPhones: ['0911 222 333 nhánh 2.'] }),
    'Hotline 0911 222 333 nhánh 2.',
  );
  assert.equal(
    cheSdt('Hotline +84 (0) 24 3825 1234', { allowPhones: ['024 3825 1234'] }),
    'Hotline +84 (0) 24 3825 1234',
  );
  assert.equal(
    cheSdt('Hotline 0084 24 3825 1234', { allowPhones: ['024 3825 1234'] }),
    'Hotline 0084 24 3825 1234',
  );

  assert.equal(extractPhone('Hotline 0911 222 333 (ext 102)', new Set(['0911222333'])), null);
  assert.equal(extractPhone('Hotline 0911 222 333 (máy lẻ 2)', new Set(['0911222333'])), null);
  assert.equal(extractPhone('Hotline 0911 222 333 nhánh 2.', new Set(['0911222333'])), null);
  assert.equal(extractPhone('Hotline 0911 222 333 (ext 102)', new Set(['0911 222 333 (ext 102)'])), null);
  assert.equal(extractPhone('Hotline +84 (0) 24 3825 1234', new Set(['02438251234'])), null);
  assert.equal(
    extractPhone('Hotline 0911 222 333 (ext 102), khách 0987 654 321', new Set(['0911222333'])),
    '0987654321',
  );
});

test('ZALO-R7-03: không ReDoS (< 150ms trên 25KB+) và tất cả tệp lõi < 300 dòng', () => {
  const adversarial = [
    '{\n  "cccd"\n  :\n  "abc"\n},\n'.repeat(1200),
    `cccd${'\n  '.repeat(9000)}abc`,
    `passport${'\n  '.repeat(9000)}abc`,
    `TPBank ${'AB CD '.repeat(4500)}khong co so`,
  ];
  for (const big of adversarial) {
    assert.ok(big.length > 25_000, 'Mẫu đo ReDoS phải > 25KB');
    const t0 = performance.now();
    assert.equal(findLeak(big), null);
    assert.equal(redact(big), big);
    const elapsed = performance.now() - t0;
    assert.ok(elapsed < 150, `Phải chạy < 150ms (thực tế ${elapsed.toFixed(1)}ms)`);
  }

  for (const rel of ['core/redact.js', 'core/sanitizer.js', 'core/sdt.js', 'core/customers.js']) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines < 300, `${rel} dài ${lines} dòng (phải < 300)`);
  }
});
