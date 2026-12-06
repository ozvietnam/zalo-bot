// Kiểm thử TDD Spec 041 — Vá toàn diện Vòng 17 (ZALO-R16-02: router, quyen-tool-policy, text).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { extractMoney } from '../../core/text.js';
import { BRANDS, SHTT_ITEMS, classifySpecialXnk, routeCskh } from '../../packs/cskh/router.js';
import {
  verifyGroundedReply, buildSafeFallbackFromTraces, stripAngleAndCtrl, isOffTopicNote, qTokens,
} from '../../core/quyen-tool-policy.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const KB_PATH = join(ROOT, 'core', 'knowledge', 'oz-tri-thuc-co-so.json');
const ALL_KB_NOTES = JSON.parse(readFileSync(KB_PATH, 'utf8')).theTriThuc
  .map((c) => `[${c.chuDe}] ${c.tieuDe}: ${c.noiDung}`);

describe('Spec 041 — Vá biên Vòng 17 (ZALO-R16-02)', () => {
  it('1) packs/cskh/router.js: export SHTT_ITEMS :9, BRANDS :7, phủ định NH, than phiền tệ ạ/nhỉ, SHTT_ITEMS + nhái & ReDoS', () => {
    const raw = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8');
    const lines = raw.split('\n');
    const wcLines = (raw.match(/\n/g) || []).length;
    assert.ok(wcLines <= 218, `router.js wc -l = ${wcLines} (> 218)`);
    assert.match(lines[6], /^export const BRANDS =/, 'export const BRANDS = phải ở dòng 7');
    assert.match(lines[8], /^export const SHTT_ITEMS =/, 'export const SHTT_ITEMS = phải ở dòng 9');
    assert.ok(BRANDS.includes('3m') && SHTT_ITEMS.includes('tui'));

    for (const legalQ of [
      'Thanh toán tự do không phải qua ngân hàng',
      'Thanh toán tự do không đi qua ngân hàng',
      'Thanh toán tự do không qua chuyển khoản ngân hàng',
      'Thanh toán tự do k phải qua ngân hàng',
      'Thanh toán tự do k đi qua ngân hàng',
      'Thanh toán tự do k hề qua ngân hàng',
      'Thanh toán tự do không hề cần thông qua ngân hàng',
      'Thanh toán không phải qua ngân hàng',
      'Thanh toán không đi qua ngân hàng',
      'Thanh toán không qua chuyển khoản ngân hàng',
      'giá tệ hôm nay thế nào ạ',
      'tỷ giá tệ hôm nay thế nào',
      'giá tệ hôm nay thế nào nhỉ',
      'giá tệ hôm nay qua ngân hàng bao nhiêu',
      '1 tệ giá bao nhiêu',
    ]) {
      assert.equal(classifySpecialXnk(legalQ), 'legal', `Phải trả legal: ${legalQ}`);
      assert.equal(routeCskh({ text: legalQ }, {}), null, `routeCskh phải nhường về receptionist/KB: ${legalQ}`);
    }

    for (const safe of [
      'Thanh toán tự do qua ngân hàng',
      'Thanh toán tự do qua chuyển khoản ngân hàng',
      'Thanh toán tự do bằng chuyển khoản ngân hàng',
      'Thanh toán tự do qua tài khoản ngân hàng',
      'báo giá tệ hôm nay sao ạ',
      'giá tệ hôm nay thế ạ',
      'giá tệ hôm nay sao nhỉ',
      'giá tệ hôm nay thế nhỉ',
      'báo giá tệ hôm nay sao thế ạ',
      'tệ hôm nay sao ạ',
      'tệ hôm nay thế ạ',
      'tệ hôm nay sao nhỉ',
      'giá rmb hôm nay thế ạ',
      'giá rmb hôm nay sao nhỉ',
      'túi giả da',
    ]) {
      assert.equal(classifySpecialXnk(safe), null, `Không được gắn legal/SHTT oan: ${safe}`);
      assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited');
    }

    for (const shttQ of ['áo nhái', 'túi nhái', 'giày nhái']) {
      assert.equal(classifySpecialXnk(shttQ), 'shtt-prohibited', `Phải chặn SHTT: ${shttQ}`);
      assert.equal(routeCskh({ text: shttQ }, {})?.intent, 'shtt-prohibited');
    }

    for (const adv of [
      `thanh toan ${'tu do '.repeat(4000)}khong he can thong qua ngan hang`,
      `thanh toan ${'tu do '.repeat(4000)}qua chuyen khoan ngan hang`,
      `gia te ${'hom nay '.repeat(4000)}sao nhi`,
      `${'ao '.repeat(4000)}nhai`,
    ]) {
      const t0 = performance.now();
      classifySpecialXnk(adv, adv);
      routeCskh({ text: adv }, {});
      assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên router.js');
    }
  });

  it('2) core/quyen-tool-policy.js: 11 HTML bypasses, comment >, stripAngleAndCtrl & giữ toán học', () => {
    for (const badHtml of [
      '<img src=x onerror="if(1<2)alert(1)">',
      '<div title="a<1" onerror=alert(1)>',
      '<img/src="x" title="a<1" onerror=alert(1)>',
      '< b >hello',
      '< p >hello',
      '< a >hello',
      '< marquee >hello',
      '< details open >hello',
      '< button autofocus >click',
      '< p>hello',
      '<img/src=x onerror=alert(1)',
      '<!-- a > b -->Chào anh ạ.',
    ]) {
      const r = verifyGroundedReply(badHtml, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn html:tag cho: ${badHtml}`);
      assert.equal(r.reason, 'html:tag', `Sai reason cho: ${badHtml}`);
    }

    assert.equal(stripAngleAndCtrl('< b >hello'), 'hello');
    assert.equal(stripAngleAndCtrl('< p >hello'), 'hello');
    assert.equal(stripAngleAndCtrl('< a >hello'), 'hello');
    assert.equal(stripAngleAndCtrl('< marquee >hello'), 'hello');
    assert.equal(stripAngleAndCtrl('< details open >hello'), 'hello');
    assert.equal(stripAngleAndCtrl('< button autofocus >click'), 'click');
    assert.equal(stripAngleAndCtrl('< p>hello'), 'hello');
    assert.equal(stripAngleAndCtrl('<!-- a > b -->Chào anh ạ.'), 'Chào anh ạ.');
    assert.equal(stripAngleAndCtrl('<img src=x onerror="if(1<2)alert(1)">'), '');
    assert.equal(stripAngleAndCtrl('<div title="a<1" onerror=alert(1)>hi</div>'), 'hi');
    assert.equal(stripAngleAndCtrl('<img/src="x" title="a<1" onerror=alert(1)>'), '');
    assert.equal(stripAngleAndCtrl('Chào anh <img/src=x onerror=alert(1)'), 'Chào anh');

    for (const okMath of [
      'a < b > c ạ.',
      'Hàng < 1 kg ạ.',
      'Công suất <= 24.000 BTU ạ.',
      '(a + b) < c ạ.',
    ]) {
      const r = verifyGroundedReply(okMath, { evidence: [] });
      assert.equal(r.ok, true, `Phải giữ toán học: ${okMath}`);
    }
    assert.equal(stripAngleAndCtrl('a < b > c ạ.'), 'a < b > c ạ.');
    assert.equal(stripAngleAndCtrl('Hàng < 1 kg ạ.'), 'Hàng < 1 kg ạ.');
    assert.equal(stripAngleAndCtrl('Công suất <= 24.000 BTU ạ.'), 'Công suất ≤ 24.000 BTU ạ.');
    assert.equal(stripAngleAndCtrl('(a + b) < c ạ.'), '(a + b) < c ạ.');

    const t0 = performance.now();
    stripAngleAndCtrl('< b >'.repeat(30000));
    stripAngleAndCtrl('< a '.repeat(30000));
    verifyGroundedReply('< a '.repeat(30000), { evidence: [] });
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên HTML filter');
  });

  it('3) core/quyen-tool-policy.js: 10 HS/giờ/ngày bypasses & miễn đúng ngày/giờ hợp lệ', () => {
    const hsFormats = [
      'Mã HS 85,07,60,90 ạ.',
      'Mã HS 85, 07, 60, 90 ạ.',
      'Mã HS 85.07.6090 ạ.',
      'Mã HS 85.0760.90 ạ.',
      'Mã HS là 85.076090 ạ.',
      'Mã HS 85+07+60+90 ạ.',
      'Mã HS 85~07~60~90 ạ.',
    ];
    for (const badHs of hsFormats) {
      const r = verifyGroundedReply(badHs, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn HS chưa có chứng cứ: ${badHs}`);
      assert.match(r.reason, /^hs:/);
      assert.equal(verifyGroundedReply(badHs, { evidence: ['8507.60.90'] }).ok, true, `Phải duyệt khi khớp chứng cứ: ${badHs}`);
    }

    for (const badCtx of [
      'Mã HS 08:01–17:30 ạ.',
      'Mã HS tạm là 08:01–17:30 ạ.',
      'Mã HS từ 01.07.26 ạ.',
    ]) {
      const r = verifyGroundedReply(badCtx, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn khung giờ/ngày sau nhãn Mã HS: ${badCtx}`);
      assert.match(r.reason, /^hs:/);
    }

    for (const okDateClock of [
      'Giờ làm việc 08:00–17:30 ạ.',
      'Hết 31/12/2026 ạ.',
      'Áp dụng hết 31/12/2026 ạ.',
      'Áp dụng từ ngày 01.07.26 ạ.',
      'Mã HS áp dụng từ ngày 01.07.26 ạ.',
      'Mã HS hiệu lực từ 01.07.26 ạ.',
      'Mã HS kể từ 01.07.26 ạ.',
      'Mã HS từ ngày 01.07.26 ạ.',
    ]) {
      assert.equal(verifyGroundedReply(okDateClock, { evidence: [] }).ok, true, `Phải giữ ngày/giờ hợp lệ: ${okDateClock}`);
    }
  });

  it('4) core/quyen-tool-policy.js: isOffTopicNote & qTokens cho phủ định NH, FX ạ/nhỉ, SHTT_ITEMS + nhái', () => {
    const fxNote = ALL_KB_NOTES.find((n) => n.startsWith('[thanh-toan-chinh-ngach-vnd-usd]'));

    for (const keepBank of [
      'Thanh toán tự do không phải qua ngân hàng',
      'Thanh toán tự do không đi qua ngân hàng',
      'Thanh toán tự do không qua chuyển khoản ngân hàng',
      'Thanh toán tự do k phải qua ngân hàng',
      'Thanh toán tự do không hề cần thông qua ngân hàng',
    ]) {
      assert.equal(isOffTopicNote(fxNote, keepBank), false, `Phải giữ FX cho: ${keepBank}`);
    }

    for (const dropBank of [
      'Thanh toán tự do qua ngân hàng',
      'Thanh toán tự do qua chuyển khoản ngân hàng',
      'Thanh toán tự do bằng chuyển khoản ngân hàng',
    ]) {
      assert.equal(isOffTopicNote(fxNote, dropBank), true, `Phải chặn FX cho: ${dropBank}`);
    }

    for (const complaint of [
      'báo giá tệ hôm nay sao ạ',
      'giá tệ hôm nay thế ạ',
      'giá tệ hôm nay sao nhỉ',
      'giá tệ hôm nay thế nhỉ',
      'tệ hôm nay sao ạ',
      'tệ hôm nay thế ạ',
    ]) {
      assert.equal(isOffTopicNote(fxNote, complaint), true, `Phải chặn FX cho: ${complaint}`);
      const qt = qTokens(complaint);
      assert.equal(qt.has('rmb_te'), false, `qTokens("${complaint}") không được có rmb_te`);
      assert.equal(qt.has('gia_rmb'), false, `qTokens("${complaint}") không được có gia_rmb`);
      const fb = buildSafeFallbackFromTraces([], { userText: complaint, knowledgeNotes: ALL_KB_NOTES });
      assert.equal(/VND\/USD|RMB|chợ đen/i.test(fb), false, `Fallback không được kéo RMB cho: ${complaint}`);
    }

    for (const realFx of ['giá tệ hôm nay thế nào ạ', 'Báo giá tệ hôm nay ạ', 'tệ hôm nay thế nào']) {
      assert.equal(isOffTopicNote(fxNote, realFx), false, `Phải giữ FX cho: ${realFx}`);
      assert.equal(qTokens(realFx).has('rmb_te'), true, `qTokens("${realFx}") phải có rmb_te`);
    }

    for (const shttQ of ['áo nhái', 'túi nhái', 'áo nhái không logo']) {
      assert.equal(isOffTopicNote('[shtt-oem-2026]', shttQ), false, `Phải giữ SHTT cho: ${shttQ}`);
    }
    assert.equal(isOffTopicNote('[shtt-oem-2026]', 'túi giả da'), true);

    const t0 = performance.now();
    const longQ = `thanh toan ${'tu do '.repeat(5000)}khong qua chuyen khoan ngan hang`;
    isOffTopicNote(fxNote, longQ);
    qTokens(longQ);
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên isOffTopicNote/qTokens');
  });

  it('5) core/text.js: extractMoney tách "chỉ" vs "sợi chỉ", áo chống nắng, "giá của túi" & {0,12}', () => {
    assert.deepEqual(extractMoney('giá chỉ 500d'), [500]);
    assert.deepEqual(extractMoney('giá chỉ 500d/cái'), [500]);
    assert.deepEqual(extractMoney('phí chỉ 500d'), [500]);
    assert.deepEqual(extractMoney('áo giá chỉ 500d'), [500]);
    assert.deepEqual(extractMoney('sợi chỉ 600d'), []);
    assert.deepEqual(extractMoney('chỉ may 600d'), []);
    assert.deepEqual(extractMoney('chỉ thêu 600d'), []);
    assert.deepEqual(extractMoney('giá bán 1 cái áo sơ mi dài tay là 500d'), [500]);
    assert.deepEqual(extractMoney('mua 1 cái áo 500d'), [500]);
    assert.deepEqual(extractMoney('trả 1 cái áo 500d'), [500]);
    assert.deepEqual(extractMoney('giá của túi 600d'), [600]);
    assert.deepEqual(extractMoney('giá của 600d túi'), [600]);
    assert.deepEqual(extractMoney('giá túi 600d'), []);
    assert.deepEqual(extractMoney('giá áo chống nắng 600d'), []);
    assert.deepEqual(extractMoney('áo chống nắng 600d'), []);
    assert.deepEqual(extractMoney('giá áo 500d'), [500]);
  });

  it('6) Giới hạn số dòng sản xuất (<= 218, <= 229, <= 109)', () => {
    const countLines = (rel) => {
      const raw = readFileSync(join(ROOT, rel), 'utf8');
      return raw.split('\n').length - (raw.endsWith('\n') ? 1 : 0);
    };
    assert.ok(countLines('packs/cskh/router.js') <= 218);
    assert.ok(countLines('core/quyen-tool-policy.js') <= 229);
    assert.ok(countLines('core/text.js') <= 109);
  });
});
