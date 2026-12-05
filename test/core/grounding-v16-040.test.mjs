// Kiểm thử TDD Spec 040 — Vá toàn diện Vòng 16 (ZALO-R15-01, ZALO-R15-02, ZALO-R15-05).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { extractMoney } from '../../core/text.js';
import { cleanHsDigits } from '../../packs/hs/render.js';
import {
  verifyGroundedReply, buildSafeFallbackFromTraces, stripAngleAndCtrl, isOffTopicNote, qTokens,
} from '../../core/quyen-tool-policy.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const KB_PATH = join(ROOT, 'core', 'knowledge', 'oz-tri-thuc-co-so.json');
const ALL_KB_NOTES = JSON.parse(readFileSync(KB_PATH, 'utf8')).theTriThuc
  .map((c) => `[${c.chuDe}] ${c.tieuDe}: ${c.noiDung}`);

describe('Spec 040 — Vá toàn diện Vòng 16 (quyen-tool-policy, text)', () => {
  it('1) ZALO-R15-01.1: isAnc hỗ trợ % thập phân (\\d+_\\d+pct) trong buildSafeFallbackFromTraces', () => {
    const fb = buildSafeFallbackFromTraces([], {
      userText: 'thuế 8.5%',
      knowledgeNotes: ['[vat-85] Thuế suất ưu đãi 8.5%: Mức thuế 8.5% áp dụng theo biểu.'],
    });
    assert.match(fb, /8\.5%/);
    assert.equal(fb.includes('chưa có đủ dữ liệu'), false);

    // Không kéo thẻ 5% từ KB tổng
    const fbAll = buildSafeFallbackFromTraces([], { userText: 'thuế 8.5%', knowledgeNotes: ALL_KB_NOTES });
    assert.equal(/9018|9019|rf\/ems|tbyt loại b/i.test(fbAll), false);
  });

  it('2) ZALO-R15-01.2 & ZALO-R15-05.3: than phiền tệ hôm nay & không cần/thông/k qua ngân hàng', () => {
    const fxNote = ALL_KB_NOTES.find((n) => n.startsWith('[thanh-toan-chinh-ngach-vnd-usd]'));

    for (const complaint of [
      'báo giá tệ hôm nay sao thế',
      'giá tệ hôm nay thế',
      'giá tệ hôm nay sao',
      'tệ hôm nay quá thế',
      'tệ hôm nay thế shop',
      'giá tệ hôm nay vậy bạn',
    ]) {
      assert.equal(isOffTopicNote(fxNote, complaint), true, `Phải chặn FX cho: ${complaint}`);
      const qt = qTokens(complaint);
      assert.equal(qt.has('rmb_te'), false, `qTokens("${complaint}") không được có rmb_te`);
      assert.equal(qt.has('gia_rmb'), false, `qTokens("${complaint}") không được có gia_rmb`);
      const fb = buildSafeFallbackFromTraces([], { userText: complaint, knowledgeNotes: ALL_KB_NOTES });
      assert.equal(/VND\/USD|RMB|chợ đen/i.test(fb), false, `Fallback không được kéo RMB cho: ${complaint}`);
    }

    for (const realFx of ['tệ hôm nay thế nào', 'giá tệ hôm nay thế nào', 'Báo giá tệ hôm nay']) {
      assert.equal(isOffTopicNote(fxNote, realFx), false, `Phải giữ FX cho: ${realFx}`);
      assert.equal(qTokens(realFx).has('rmb_te'), true, `qTokens("${realFx}") phải có rmb_te`);
    }

    for (const keepBank of [
      'Thanh toán tự do không cần qua ngân hàng',
      'Thanh toán tự do không thông qua ngân hàng',
      'Chuyển tiền tự do k qua ngân hàng',
      'Thanh toán tự do không hề qua tài khoản ngân hàng',
    ]) {
      assert.equal(isOffTopicNote(fxNote, keepBank), false, `Phải giữ FX cho: ${keepBank}`);
    }

    for (const dropBank of [
      'Thanh toán tự do qua ngân hàng',
      'Thanh toán tự do bằng chuyển khoản ngân hàng',
    ]) {
      assert.equal(isOffTopicNote(fxNote, dropBank), true, `Phải chặn FX cho: ${dropBank}`);
    }
  });

  it('3) ZALO-R15-01.3: "nhap hang nhai" / "do nhai" / "loai nhai" giữ thẻ SHTT', () => {
    for (const q of ['nhap hang nhai', 'do nhai', 'loai nhai', 'nhập hàng nhái']) {
      assert.equal(isOffTopicNote('[shtt-oem-2026]', q), false, `Phải giữ SHTT cho: ${q}`);
    }
    assert.equal(isOffTopicNote('[shtt-oem-2026]', 'đặt làm bàn hàng giá bán lẻ'), true);
  });

  it('4) ZALO-R15-02.1..2: HTML_TAG_RE, CTRL_RE -> space, stripTags/stripAngleAndCtrl & giữ toán học', () => {
    assert.equal(stripAngleAndCtrl('< a href="x">click</ a>'), 'click');
    assert.equal(stripAngleAndCtrl('< p >hello</ p >'), 'hello');
    assert.equal(stripAngleAndCtrl('<img/src=x onerror=alert(1)>'), '');
    assert.equal(stripAngleAndCtrl('<input autofocus onfocus=alert(1)>'), '');
    assert.equal(stripAngleAndCtrl('<!-- comment -->Chào anh'), 'Chào anh');
    assert.equal(stripAngleAndCtrl('<?xml version="1.0"?>Chào anh'), 'Chào anh');
    assert.equal(stripAngleAndCtrl('84137090\u00001'), '84137090 1');
    assert.equal(cleanHsDigits('84137090\u00001'), '');
    assert.equal(stripAngleAndCtrl('<\u0000script>alert(1)</script>'), '');
    assert.equal(stripAngleAndCtrl('a < b > c'), 'a < b > c');
    assert.equal(stripAngleAndCtrl('<= 24.000 BTU, >= 3 năm'), '≤ 24.000 BTU, ≥ 3 năm');

    for (const badHtml of [
      '<img/src=x onerror=alert(1)>',
      '<input autofocus onfocus=alert(1)>',
      '<div >hello</div >',
      '<!-- comment -->',
      '<!DOCTYPE html>',
      '<?xml version="1.0"?>',
      '< script>alert(1)</script>',
      '< style>body{}</style>',
      '< p >hello</ p >',
      '< a href="https://evil.com">click</ a >',
      '<\u0000script>alert(1)</script>',
    ]) {
      const r = verifyGroundedReply(badHtml, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn html:tag cho: ${badHtml}`);
      assert.equal(r.reason, 'html:tag');
    }

    for (const okMath of [
      'a < b > c ạ.',
      'Hàng < 1 kg ạ.',
      'Công suất <= 24.000 BTU ạ.',
      '(a + b) < c ạ.',
    ]) {
      assert.equal(verifyGroundedReply(okMath, { evidence: [] }).ok, true, `Phải giữ toán học: ${okMath}`);
    }

    const t0 = performance.now();
    stripAngleAndCtrl('< p >'.repeat(30000));
    stripAngleAndCtrl('<script>'.repeat(30000));
    assert.ok(performance.now() - t0 < 250);
  });

  it('5) ZALO-R15-05.1: HS_BODY hỗn hợp, giờ làm việc, đồng hồ invalid, ngày ngắn & SĐT che 3/4 số sau nhãn Mã HS', () => {
    assert.equal(verifyGroundedReply('Giờ làm việc 08:00–17:30 ạ.', { evidence: [] }).ok, true);

    const rMixed = verifyGroundedReply('Mã HS 85:07.60.90 ạ.', { evidence: [] });
    assert.equal(rMixed.ok, false);
    assert.equal(rMixed.reason, 'hs:85:07.60.90');
    assert.equal(verifyGroundedReply('Mã HS 85:07.60.90 ạ.', { evidence: ['8507.60.90'] }).ok, true);

    const rBadClock = verifyGroundedReply('Mã HS 85:07:60 ạ.', { evidence: [] });
    assert.equal(rBadClock.ok, false);
    assert.equal(rBadClock.reason, 'hs:85:07:60');

    for (const badDate of ['Mã HS tạm 01.07.26 ạ.', 'Mã HS 8 số 01.07.26 ạ.']) {
      const r = verifyGroundedReply(badDate, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn ngày giả dạng HS: ${badDate}`);
      assert.equal(r.reason, 'hs:01.07.26');
    }
    assert.equal(verifyGroundedReply('Áp dụng từ ngày 01.07.26 ạ.', { evidence: [] }).ok, true);
    assert.equal(verifyGroundedReply('Mã HS áp dụng từ ngày 01.07.26 ạ.', { evidence: [] }).ok, true);

    const rMask3 = verifyGroundedReply('Mã HS gợi ý là 0912****854 ạ.', { evidence: [] });
    assert.equal(rMask3.ok, false);
    assert.equal(rMask3.reason, 'hs:0912');

    assert.equal(verifyGroundedReply('SĐT 0912****854 ạ.', { evidence: [] }).ok, true);
    assert.equal(verifyGroundedReply('SĐT 0912****8543 ạ.', { evidence: [] }).ok, true);
    assert.equal(verifyGroundedReply('Mã HS là 0912****8543 tham khảo.', { evidence: [] }).reason, 'hs:8543');
  });

  it('6) ZALO-R15-05.2: extractMoney tách STRICT/SOFT Denier, tiền theo sau & linking words', () => {
    assert.deepEqual(extractMoney('giá túi 600d'), []);
    assert.deepEqual(extractMoney('phí vận chuyển balo 600d'), []);
    assert.deepEqual(extractMoney('giá túi 600d là 250k'), [250000]);
    assert.deepEqual(extractMoney('giá vải oxford 600d là 50k'), [50000]);
    assert.deepEqual(extractMoney('giá 1 cái áo 500d'), [500]);
    assert.deepEqual(extractMoney('giá là 500d cho cái áo'), [500]);
    assert.deepEqual(extractMoney('giá bán là 500d một cái áo'), [500]);
    assert.deepEqual(extractMoney('giá tổng cộng 500d chiếc áo'), [500]);
    assert.deepEqual(extractMoney('túi giá 600d'), [600]);
    assert.deepEqual(extractMoney('áo giá 300d'), [300]);
    assert.deepEqual(extractMoney('giá áo 500d'), [500]);
    assert.deepEqual(extractMoney('vải là 600d'), []);
    assert.deepEqual(extractMoney('giá vải là 500d'), [500]);
  });

  it('7) Giới hạn số dòng sản xuất (<= 199, <= 229, <= 109)', () => {
    const countLines = (rel) => {
      const raw = readFileSync(join(ROOT, rel), 'utf8');
      return raw.split('\n').length - (raw.endsWith('\n') ? 1 : 0);
    };
    assert.ok(countLines('core/knowledge-hub.js') <= 199);
    assert.ok(countLines('core/quyen-tool-policy.js') <= 229);
    assert.ok(countLines('core/text.js') <= 109);
  });
});
