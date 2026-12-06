// Kiểm thử TDD Spec 042 — Vá biên Vòng 18 (ZALO-R17-02: router, quyen-tool-policy, text).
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

describe('Spec 042 — Vá biên Vòng 18 (ZALO-R17-02)', () => {
  it('1) core/quyen-tool-policy.js: ký tự vô hình ZWSP/CGJ & giữ toán học nhiều từ', () => {
    for (const badHtml of [
      '<\u200Bimg src=x onerror=alert(1)>',
      '<\u034Fimg src=x onerror=alert(1)>',
      '< details open >hello',
      '< button autofocus >click',
      'x < div > y',
    ]) {
      const r = verifyGroundedReply(badHtml, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn html:tag cho: ${badHtml}`);
      assert.equal(r.reason, 'html:tag', `Sai reason cho: ${badHtml}`);
    }

    assert.equal(stripAngleAndCtrl('<\u200Bimg src=x onerror=alert(1)>'), '');
    assert.equal(stripAngleAndCtrl('<\u034Fimg src=x onerror=alert(1)>'), '');
    assert.equal(stripAngleAndCtrl('< details open >hello'), 'hello');
    assert.equal(stripAngleAndCtrl('< button autofocus >click'), 'click');

    for (const okMath of [
      'x < y và y > z',
      'Nếu A < B thì C > D',
      'a < b > c ạ.',
      'a < b and c > d',
    ]) {
      assert.equal(verifyGroundedReply(okMath, { evidence: [] }).ok, true, `Phải giữ toán học: ${okMath}`);
      assert.equal(stripAngleAndCtrl(okMath), okMath, `Không được cắt cụt toán học: ${okMath}`);
    }

    const t0 = performance.now();
    stripAngleAndCtrl('x < y và y > z '.repeat(4000));
    verifyGroundedReply('x < y và y > z '.repeat(4000), { evidence: [] });
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên HTML filter');
  });

  it('2) core/quyen-tool-policy.js: HS_BODY (+, ~, , 3+3+2, 3+2+3) & cửa sổ 96 ký tự HS_CTX_BEFORE', () => {
    for (const badHs of [
      'Mã HS 8507+60+90 ạ.',
      'Mã HS 8507~60~90 ạ.',
      'Mã HS 8507+6090 ạ.',
      'Mã HS 8507~6090 ạ.',
      'Mã HS 8507,6090 ạ.',
      'Mã HS 8507+60.90 ạ.',
      'Mã HS 850.760.90 ạ.',
      'Mã HS 850.76.090 ạ.',
    ]) {
      const r = verifyGroundedReply(badHs, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn HS chưa có chứng cứ: ${badHs}`);
      assert.match(r.reason, /^hs:/);
      assert.equal(verifyGroundedReply(badHs, { evidence: ['8507.60.90'] }).ok, true, `Phải duyệt khi khớp chứng cứ: ${badHs}`);
    }

    assert.equal(verifyGroundedReply('Tham khảo 850.760 ạ.', { evidence: [] }).ok, true, 'Không khớp 6 chữ số 3+3');

    for (const badCtx of [
      'Mã HS tham khảo cho sản phẩm nhập khẩu của anh/chị là 01.07.26 ạ.',
      'Mã HS của lô máy công nghiệp nhập khẩu này là 08:01–17:30 ạ.',
      'Mã HS từ 01.07.26 ạ.',
      'Mã HS 08:01–17:30 ạ.',
    ]) {
      const r = verifyGroundedReply(badCtx, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn ngày/giờ sau nhãn Mã HS: ${badCtx}`);
      assert.match(r.reason, /^hs:/);
    }

    for (const okWithEv of [
      'Mã HS 8507.60.90, giờ làm 08:00–17:30 ạ.',
      'Mã HS 8507.60.90 từ 01.07.26 sẽ áp dụng thuế mới.',
    ]) {
      assert.equal(verifyGroundedReply(okWithEv, { evidence: ['8507.60.90'] }).ok, true, `Phải cho phép khi có mã HS trước đó: ${okWithEv}`);
    }
    assert.equal(verifyGroundedReply('Mã HS áp dụng từ ngày 01.07.26 ạ.', { evidence: [] }).ok, true);
  });

  it('3) core/quyen-tool-policy.js: SHTT giả, bank chuyển qua, báo giá tệ giúp em & văn phòng thứ 7', () => {
    const fxNote = ALL_KB_NOTES.find((n) => n.startsWith('[thanh-toan-chinh-ngach-vnd-usd]'));
    const officeNote = ALL_KB_NOTES.find((n) => n.startsWith('[van-phong]'));

    for (const shttQ of [
      'túi giả', 'giày giả', 'áo giả', 'nước hoa giả',
      'đồng hồ giả', 'mỹ phẩm giả', 'nhập túi giả về bán', 'áo giả Gucci', 'ao gia Gucci',
    ]) {
      assert.equal(isOffTopicNote('[shtt-oem-2026]', shttQ), false, `Phải giữ SHTT cho: ${shttQ}`);
    }
    for (const safeShtt of ['túi giả da', 'đặt làm bàn hàng giá bán lẻ', 'đồng hồ giả cổ', 'áo giả lông']) {
      assert.equal(isOffTopicNote('[shtt-oem-2026]', safeShtt), true, `Phải coi là off-topic SHTT: ${safeShtt}`);
    }

    assert.equal(isOffTopicNote(fxNote, 'Thanh toán tự do không phải chuyển qua ngân hàng'), false);
    assert.equal(isOffTopicNote(fxNote, 'Thanh toán tự do chuyển qua ngân hàng'), true);

    assert.equal(isOffTopicNote(fxNote, 'báo giá tệ hôm nay giúp em với ạ'), true);
    assert.equal(qTokens('báo giá tệ hôm nay giúp em với ạ').has('rmb_te'), false);
    assert.equal(qTokens('báo giá tệ hôm nay giúp em với ạ').has('gia_rmb'), false);
    const fb = buildSafeFallbackFromTraces([], { userText: 'báo giá tệ hôm nay giúp em với ạ', knowledgeNotes: ALL_KB_NOTES });
    assert.equal(/VND\/USD|RMB|chợ đen/i.test(fb), false);

    for (const realFx of ['Báo giá tệ hôm nay', 'Báo giá tệ hôm nay ạ', 'Đổi cọc sang tệ giúp em']) {
      assert.equal(isOffTopicNote(fxNote, realFx), false, `Phải giữ FX cho: ${realFx}`);
    }

    for (const offQ of ['bên mình làm việc thứ 7 không', 'bên mình mở thứ 7 không', 'chủ nhật có làm không', 'cho anh địa chỉ để anh ghé trao đổi']) {
      assert.equal(isOffTopicNote(officeNote, offQ), false, `Phải giữ [van-phong] cho: ${offQ}`);
    }

    const t0 = performance.now();
    const longQ = `bao gia ${'te '.repeat(4000)}hom nay giup em voi a`;
    isOffTopicNote(fxNote, longQ);
    qTokens(longQ);
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên isOffTopicNote/qTokens');
  });

  it('4) packs/cskh/router.js: SHTT giả, miễn oan 3M, bank chuyển qua & giữ nguyên 3M giá sỉ', () => {
    for (const shttQ of [
      'túi giả', 'giày giả', 'áo giả', 'nước hoa giả',
      'đồng hồ giả', 'mỹ phẩm giả', 'nhập túi giả về bán', 'áo giả Gucci', 'ao gia Gucci',
    ]) {
      assert.equal(classifySpecialXnk(shttQ), 'shtt-prohibited', `Phải chặn SHTT: ${shttQ}`);
      assert.equal(routeCskh({ text: shttQ }, {})?.intent, 'shtt-prohibited', `routeCskh phải chặn SHTT: ${shttQ}`);
    }

    for (const safe of [
      'túi giả da',
      'túi giá rẻ',
      'đặt làm tấm mica 3M',
      'lưới thép 3M',
      'đặt làm lưới thép 3M',
      'bạt phủ 3M',
      'đặt làm bạt phủ 3M',
      'cuộn băng dính 3M',
      'Thanh toán tự do chuyển qua ngân hàng',
    ]) {
      assert.equal(classifySpecialXnk(safe), null, `Không được chặn oan: ${safe}`);
      assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited');
    }

    for (const blocked3m of [
      'Băng keo 3M giá sỉ',
      'Băng keo 3M nguồn sỉ',
      'Băng keo 3M bán buôn sỉ',
      'Mua sỉ băng keo 3M',
      'Băng keo 3M dài 3m giá sỉ',
    ]) {
      assert.equal(classifySpecialXnk(blocked3m), 'shtt-prohibited', `Vẫn phải chặn 3M sỉ: ${blocked3m}`);
    }

    assert.equal(classifySpecialXnk('Thanh toán tự do không phải chuyển qua ngân hàng'), 'legal');
    assert.equal(routeCskh({ text: 'Thanh toán tự do không phải chuyển qua ngân hàng' }, {}), null);
  });

  it('5) core/text.js: extractMoney tách số tiền lớn .000/10000+, chữ D hoa & "chỉ"/"giá của"', () => {
    assert.deepEqual(extractMoney('Giá áo chống nắng 500.000d'), [500000]);
    assert.deepEqual(extractMoney('500000d'), [500000]);
    assert.deepEqual(extractMoney('Giá túi 500.000d'), [500000]);
    assert.deepEqual(extractMoney('250000d'), [250000]);
    assert.deepEqual(extractMoney('Giá balo 500.000d'), [500000]);
    assert.deepEqual(extractMoney('giá 500.000D'), [500000]);
    assert.deepEqual(extractMoney('giá bán 1 cái áo khoác chỉ 500d'), [500]);
    assert.deepEqual(extractMoney('mua 1 cái balo chỉ 500d'), [500]);
    assert.deepEqual(extractMoney('giá của chiếc áo khoác 500d'), [500]);
    assert.deepEqual(extractMoney('giá của 1 cái túi 500d'), [500]);
    assert.deepEqual(extractMoney('giá chỉ 500D'), [500]);

    assert.deepEqual(extractMoney('giá túi 600d'), []);
    assert.deepEqual(extractMoney('giá áo chống nắng 600d'), []);
    assert.deepEqual(extractMoney('sợi chỉ 600d'), []);
    assert.deepEqual(extractMoney('giá sợi chỉ 600d'), []);
    assert.deepEqual(extractMoney('vải 600D'), []);
  });

  it('6) Giới hạn số dòng & vị trí export (<= 218, <= 229, <= 109)', () => {
    const countLines = (rel) => {
      const raw = readFileSync(join(ROOT, rel), 'utf8');
      return raw.split('\n').length - (raw.endsWith('\n') ? 1 : 0);
    };
    assert.ok(countLines('packs/cskh/router.js') <= 218);
    assert.ok(countLines('core/quyen-tool-policy.js') <= 229);
    assert.ok(countLines('core/text.js') <= 109);

    const rLines = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8').split('\n');
    assert.match(rLines[6], /^export const BRANDS =/);
    assert.match(rLines[8], /^export const SHTT_ITEMS =/);
    assert.ok(BRANDS.includes('3m') && SHTT_ITEMS.includes('tui'));
  });
});
