// Kiểm thử TDD Spec 023 (ZALO-R6-03 & ZALO-R6-05): redact/sanitizer (%3d, JSON \n, 24h/365, Passport no:, BOT_TOKEN URL), normPhoneDigits máy lẻ & chặn rò CHUA_DONG_Y qua render/renderShtt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactIdentity, findLeak } from '../../core/redact.js';
import { cheSoTaiKhoan } from '../../core/sanitizer.js';
import { normPhoneDigits, cheSdt } from '../../core/sdt.js';
import { renderError, renderClassify, laChuaDongY } from '../../packs/hs/render.js';
import { renderShtt } from '../../packs/hs/render-shtt.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const CAU_TAI_KHOAN = 'Công cụ này cần tài khoản OZ — liên hệ quản trị bot để cấu hình.';
const TB_NOI_BO = 'Tài khoản chưa đồng ý điều khoản thử nghiệm (phiên bản m2-2026-10) của Cổng OZ. Liên hệ đầu mối OZ để hoàn tất.';

test('ZALO-R6-03: findLeak & redact bắt trọn 6 đường lọt mới (%3d, JSON \\n, 24h/365, Passport no:, BOT_TOKEN URL)', () => {
  const cases = [
    ['https://example.com/?token%3dmysecret123456', 'secret', 'mysecret123456'],
    ['https://example.com/?token%3Dmysecret123456', 'secret', 'mysecret123456'],
    ['https://example.com/?a=1%26secret%3dmysecret123456%26b=2', 'secret', 'mysecret123456'],
    ['{\n  "stk"\n  :\n  "19035566778899"\n}', 'pii', '19035566778899'],
    ['{\n  "stk":\n  "19035566778899"\n}', 'pii', '19035566778899'],
    ['{\n  "stk"\n  :\n  "1903 5566 7788 99"\n}', 'pii', '1903 5566 7788 99'],
    ['TK Công ty 24h: 19035566778899', 'pii', '19035566778899'],
    ['TK Công ty 365: 19035566778899', 'pii', '19035566778899'],
    ['TK Công ty 24h 19035566778899', 'pii', '19035566778899'],
    ['MST Công ty 365 3701234567', 'pii', '3701234567'],
    ['MST Công ty 24h 3701234567', 'pii', '3701234567'],
    ['MST Công ty 365: 3701234567', 'pii', '3701234567'],
    ['Passport no: C1234567', 'pii', 'C1234567'],
    ['Passport no. C1234567', 'pii', 'C1234567'],
    ['Passport no.: C1234567', 'pii', 'C1234567'],
    ['Passport num: C1234567', 'pii', 'C1234567'],
    ['Passport num. C1234567', 'pii', 'C1234567'],
    ['Passport number: C1234567', 'pii', 'C1234567'],
    ['Passport id: C1234567', 'pii', 'C1234567'],
    ['Passport id. C1234567', 'pii', 'C1234567'],
    ['https://api.telegram.org/bot123456:ABCdefghijk12345/getMe', 'secret', 'ABCdefghijk12345'],
  ];

  for (const [input, expectedType, sensitiveToken] of cases) {
    assert.equal(findLeak(input), expectedType, `findLeak phải bắt "${input}" -> ${expectedType}`);
    const out = redact(input);
    assert.notEqual(out, input, `redact phải che "${input}"`);
    assert.equal(out.includes(sensitiveToken), false, `Không được sót "${sensitiveToken}" trong: ${out}`);
    assert.equal(findLeak(out), null, `Sau khi redact phải sạch: ${out}`);
  }
});

test('ZALO-R6-03: giữ nguyên ngoại lệ an toàn, không cắt lỡ STK nhóm số & chống ReDoS < 150ms trên 25KB+', () => {
  assert.equal(findLeak('hàng CK 85371099'), null);
  assert.equal(cheSoTaiKhoan('hàng CK 85371099'), 'hàng CK 85371099');
  assert.equal(findLeak('https://img.alicdn.com/imgextra/079090001234.jpg'), null);
  assert.match(redactIdentity('tờ khai tk 105234567890 | Passport no: C1234567', { preserveCustomsDoc: true }), /tờ khai tk 105234567890/);
  assert.equal(cheSoTaiKhoan('Ngân hàng ACB 1234 5678 9012'), 'Ngân hàng ACB ***');
  assert.equal(findLeak('MST công ty chưa có mã HS 8413709090'), null);
  assert.equal(redact('MST công ty chưa có mã HS 8413709090'), 'MST công ty chưa có mã HS 8413709090');

  const adversarial = [
    '{\n  "stk"\n  :\n  "abc"\n},\n'.repeat(1200),
    `stk${'\n  '.repeat(9000)}abc`,
    `stk ${'CongtyABC '.repeat(2600)}khong co so`,
    `MST ${'365 CongtyABC '.repeat(2000)}khong co so`,
  ];
  for (const big of adversarial) {
    assert.ok(big.length > 25_000, 'Mẫu đo ReDoS phải > 25KB');
    const t0 = performance.now();
    assert.equal(findLeak(big), null);
    assert.equal(redact(big), big);
    const elapsed = performance.now() - t0;
    assert.ok(elapsed < 150, `Phải chạy < 150ms trên 25KB+ (thực tế ${elapsed.toFixed(1)}ms)`);
  }

  for (const rel of ['core/redact.js', 'core/sanitizer.js', 'core/sdt.js', 'packs/hs/render-shtt.js']) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines < 300, `${rel} dài ${lines} dòng (phải < 300)`);
  }
});

test('ZALO-R6-05: normPhoneDigits & cheSdt xử lý đúng hậu tố máy lẻ / le / line / ext: / ext.', () => {
  for (const s of [
    '0911 222 333 máy lẻ 2',
    '0911 222 333 le 2',
    '0911 222 333 line 2',
    '0911 222 333 ext: 2',
    '0911 222 333 ext. 2',
  ]) {
    assert.equal(normPhoneDigits(s), '0911222333', `normPhoneDigits("${s}") sai`);
  }

  assert.equal(
    cheSdt('Hotline 0911 222 333 máy lẻ 2', { allowPhones: new Set(['0911 222 333 máy lẻ 2']) }),
    'Hotline 0911 222 333 máy lẻ 2',
  );
  assert.equal(
    cheSdt('Hotline 0911 222 333 máy lẻ 2, khách 0987 654 321', { allowPhones: new Set(['0911 222 333 máy lẻ 2']) }),
    'Hotline 0911 222 333 máy lẻ 2, khách ***',
  );
  assert.equal(cheSdt('Hotline 0911 222 333 máy lẻ 2'), 'Hotline *** máy lẻ 2');
});

test('ZALO-R6-05: laChuaDongY, renderError, renderClassify, renderShtt đóng sạch 3 đường rò CHUA_DONG_Y', () => {
  const noLeak = (out) => {
    assert.match(out, /Công cụ này cần tài khoản OZ — liên hệ quản trị bot để cấu hình\./);
    assert.doesNotMatch(out, /điều khoản thử nghiệm/i);
    assert.doesNotMatch(out, /đầu mối OZ/i);
    assert.doesNotMatch(out, /m2-2026-10/i);
  };

  for (const payload of [
    { ok: false, loi: 'CHUA_DONG_Y', thongBao: TB_NOI_BO },
    { ok: false, error: 'CHUA_DONG_Y', thongBao: TB_NOI_BO },
    { ok: false, code: 'CHUA_DONG_Y', data: { thongBao: TB_NOI_BO } },
    { ok: false, data: { loi: 'CHUA_DONG_Y', thongBao: TB_NOI_BO } },
    { ok: false, data: { error: 'CHUA_DONG_Y', thongBao: TB_NOI_BO } },
    { ok: false, data: { code: 'CHUA_DONG_Y', thongBao: TB_NOI_BO } },
    { ok: false, thongBao: TB_NOI_BO },
    { ok: true, data: { thongBao: TB_NOI_BO } },
  ]) {
    assert.equal(laChuaDongY(payload), true, `laChuaDongY phải trả true cho ${JSON.stringify(payload)}`);
  }

  noLeak(renderError({ ok: false, error: 'CHUA_DONG_Y', thongBao: TB_NOI_BO }));
  assert.equal(renderError({ ok: false, error: 'CHUA_DONG_Y', thongBao: TB_NOI_BO }), `⚠️ ${CAU_TAI_KHOAN}`);
  noLeak(renderError({ ok: false, code: 'CHUA_DONG_Y', data: { thongBao: TB_NOI_BO } }));
  noLeak(renderError({ ok: false, data: { loi: 'CHUA_DONG_Y', thongBao: TB_NOI_BO } }));
  noLeak(renderError({ ok: false, data: { error: 'CHUA_DONG_Y', thongBao: TB_NOI_BO } }));

  const rc = renderClassify({ ok: true, data: { trangThai: 'LOI', loi: 'CHUA_DONG_Y', thongBao: TB_NOI_BO } });
  noLeak(rc);
  const rcTextOnly = renderClassify({ ok: true, data: { trangThai: 'LOI', thongBao: TB_NOI_BO } });
  noLeak(rcTextOnly);

  const rsAnh = renderShtt({ ok: true, loi: 'CHUA_DONG_Y', thongBao: TB_NOI_BO }, { anh: true });
  noLeak(rsAnh);
  assert.doesNotMatch(rsAnh, /tham khảo/i);
  const rsData = renderShtt({ ok: true, data: { error: 'CHUA_DONG_Y', thongBao: TB_NOI_BO } }, { anh: true });
  noLeak(rsData);
  const rsTextOnly = renderShtt({ ok: true, data: { thongBao: TB_NOI_BO } }, { tenNhan: 'NIKE' });
  noLeak(rsTextOnly);
});
