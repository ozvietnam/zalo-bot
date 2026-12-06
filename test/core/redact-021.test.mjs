// Kiểm thử TDD Spec 021 (ZALO-R5-02): bắt hộ chiếu, STK/MST JSON & dấu ngoặc & CK 8 số, %3Bsecret=, ;refresh_token= & CCCD .jpg.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactIdentity, findLeak } from '../../core/redact.js';
import { anDanhVanBan } from '../../scripts/giam-sat/an-danh.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('ZALO-R5-02: bắt trọn 12/12 mẫu rò rỉ mới (passport, STK/MST JSON & (), CK 8 số, %3Bsecret=..%26, ;refresh_token=, CCCD .jpg)', () => {
  const cases = [
    ['{"passport": "C1234567"}', 'pii', 'C1234567'],
    ['Hộ chiếu B9876543', 'pii', 'B9876543'],
    ['{"stk": "19035566778899"}', 'pii', '19035566778899'],
    ['TK công ty (VND): 19035566778899', 'pii', '19035566778899'],
    ['CK 12345678', 'pii', '12345678'],
    ['{"mst": "3701234567"}', 'pii', '3701234567'],
    ['MST Công ty TNHH ABC (Việt Nam) 3701234567', 'pii', '3701234567'],
    ['https://example.com/a%3Bsecret=mytopsecret123456', 'secret', 'mytopsecret123456'],
    ['https://example.com/a%3Bsecret=mytopsecret123456%26next=1', 'secret', 'mytopsecret123456'],
    ['https://example.com/?token=secret12345678%26ok=1', 'secret', 'secret12345678'],
    ['https://example.com/a;refresh_token=myrefresh123456', 'secret', 'myrefresh123456'],
    ['https://evil.com/item/079090001234.jpg', 'pii', '079090001234'],
  ];

  for (const [input, expectedType, sensitiveToken] of cases) {
    assert.equal(findLeak(input), expectedType, `findLeak phải bắt "${input}" -> ${expectedType}`);
    const out = redact(input);
    assert.notEqual(out, input, `redact phải che "${input}"`);
    assert.equal(out.includes(sensitiveToken), false, `Không được sót "${sensitiveToken}" trong: ${out}`);
    assert.equal(findLeak(out), null, `Sau khi redact phải sạch: ${out}`);
  }

  assert.equal(anDanhVanBan('MST Công ty TNHH ABC (Việt Nam) 3701234567').includes('3701234567'), false);
  assert.equal(anDanhVanBan('Hộ chiếu B9876543').includes('B9876543'), false);
});

test('ZALO-R5-02: bảo toàn ngoại lệ TMĐT (alicdn .jpg), tờ khai tk, mã HS và chạy nhanh không ReDoS', () => {
  assert.equal(findLeak('https://img.alicdn.com/imgextra/079090001234.jpg'), null);
  assert.equal(findLeak('https://cbu01.alicdn.com/img/ibank/O1CN01/079090001234.jpg'), null);
  assert.equal(redact('https://cbu01.alicdn.com/img/ibank/O1CN01/079090001234.jpg'), 'https://cbu01.alicdn.com/img/ibank/O1CN01/079090001234.jpg');
  assert.notEqual(findLeak('https://evil.example.com/img/ibank/O1CN01/079090001234.jpg'), null);
  assert.match(redactIdentity('tờ khai tk 105234567890 | Hộ chiếu B9876543', { preserveCustomsDoc: true }), /tờ khai tk 105234567890/);
  assert.equal(findLeak('Mã HS tham khảo 8509.40.00, nhận 85094000 cái'), null);

  const big = `MST ${'CongtyABC '.repeat(2500)}khong co so`;
  const t0 = Date.now();
  assert.equal(findLeak(big), null);
  assert.equal(redact(big), big);
  assert.ok(Date.now() - t0 < 150, 'Không được dính ReDoS trên đầu vào 25KB');

  for (const rel of ['core/redact.js', 'core/sanitizer.js']) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines < 300, `${rel} dài ${lines} dòng (phải < 300)`);
  }
});
