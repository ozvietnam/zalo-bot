// Kiểm thử TDD Spec 044 — Vá biên Vòng 19 (ZALO-R18-02: core/text, core/quyen-tool-policy, packs/cskh/router).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { normVi, extractMoney } from '../../core/text.js';
import { BRANDS, SHTT_ITEMS, classifySpecialXnk, routeCskh } from '../../packs/cskh/router.js';
import {
  verifyGroundedReply, buildSafeFallbackFromTraces, stripAngleAndCtrl, isOffTopicNote, qTokens,
} from '../../core/quyen-tool-policy.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const KB_PATH = join(ROOT, 'core', 'knowledge', 'oz-tri-thuc-co-so.json');
const ALL_KB_NOTES = JSON.parse(readFileSync(KB_PATH, 'utf8')).theTriThuc
  .map((c) => `[${c.chuDe}] ${c.tieuDe}: ${c.noiDung}`);

describe('Spec 044 — Vá biên Vòng 19 (ZALO-R18-02)', () => {
  it('1) core/text.js: normVi bỏ vô hình mở rộng & extractMoney còn/giảm, D hoa, khoảng/cỡ & giá của chất liệu sợi', () => {
    for (const ch of ['\u061C', '\u180B', '\u180C', '\u180D', '\u180E', '\uFE00', '\uFE0F', '\u115F', '\u1160', '\u3164', '\uFFA0', '\u034F']) {
      assert.equal(normVi(`Ma${ch} HS${ch} 8507`), 'ma hs 8507', `normVi phải bỏ U+${ch.codePointAt(0).toString(16).toUpperCase()}`);
    }

    assert.deepEqual(extractMoney('còn 5000D'), [5000]);
    assert.deepEqual(extractMoney('giảm 500D'), [500]);
    assert.deepEqual(extractMoney('giá 500.000D'), [500000]);
    assert.deepEqual(extractMoney('giá chỉ 500D'), [500]);
    assert.deepEqual(extractMoney('bán áo khoác chỉ khoảng 500d'), [500]);
    assert.deepEqual(extractMoney('giá của 1 cái áo khoác mùa đông 500d'), [500]);
    assert.deepEqual(extractMoney('giá của chiếc áo khoác 500d'), [500]);
    assert.deepEqual(extractMoney('giá của 1 cái túi 500d'), [500]);

    for (const denier of [
      'vải 10000D',
      'sợi chỉ 15.000D',
      'vải bạt 1.500D',
      'sợi chỉ 600d',
      'giá sợi chỉ 600d',
      'giá của túi vải polyester 600d',
    ]) {
      assert.deepEqual(extractMoney(denier), [], `Không được tách tiền Denier: ${denier}`);
    }
  });

  it('2) core/quyen-tool-policy.js: INV_RE mở rộng, HTML space/bool/slash & giữ toán học A<B/C, x < y> z, < link >', () => {
    for (const badHtml of [
      '<\u061Cimg src=x onerror=alert(1)>',
      '<\u180Bimg src=x onerror=alert(1)>',
      '<\uFE00img src=x onerror=alert(1)>',
      '<\u115Fimg src=x onerror=alert(1)>',
      '<\u3164img src=x onerror=alert(1)>',
      '<\uFFA0img src=x onerror=alert(1)>',
      '< details open>hello',
      '<\u00A0details open>hello',
      '< button autofocus>click',
      '<img/src=x>',
    ]) {
      const r = verifyGroundedReply(badHtml, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn html:tag cho: ${badHtml}`);
      assert.equal(r.reason, 'html:tag', `Sai reason cho: ${badHtml}`);
    }

    assert.equal(stripAngleAndCtrl('<\u061Cimg src=x onerror=alert(1)>'), '');
    assert.equal(stripAngleAndCtrl('< details open>hello'), 'hello');
    assert.equal(stripAngleAndCtrl('<\u00A0details open>hello'), 'hello');
    assert.equal(stripAngleAndCtrl('< button autofocus>click'), 'click');
    assert.equal(stripAngleAndCtrl('<img/src=x>'), '');

    for (const safe of [
      'x < y> z',
      'gia < link > tham khao',
      'dieu kien A<B/C la dung',
      'dieu kien A < B/C va con nua',
    ]) {
      assert.equal(verifyGroundedReply(safe, { evidence: [] }).ok, true, `Không được chặn html:tag: ${safe}`);
      assert.equal(stripAngleAndCtrl(safe), safe, `Phải giữ nguyên văn bản: ${safe}`);
    }

    const rInvHs = verifyGroundedReply('Mã HS 8507\u061C60\u061C90 ạ.', { evidence: [] });
    assert.equal(rInvHs.ok, false);
    assert.match(rInvHs.reason, /^hs:/);
    assert.equal(verifyGroundedReply('Mã HS 8507\u061C60\u061C90 ạ.', { evidence: ['8507.60.90'] }).ok, true);

    const t0 = performance.now();
    stripAngleAndCtrl('dieu kien A<B/C la dung '.repeat(3000));
    verifyGroundedReply('x < y> z '.repeat(3000), { evidence: [] });
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên HTML filter');
  });

  it('3) core/quyen-tool-policy.js: HS khoảng trắng/xuống dòng, bảng Markdown, nhóm SP/máy, từ/trước & bảng chi tiết', () => {
    for (const hsMsg of [
      'Mã HS 850 760 90 ạ.',
      'Mã HS 850 76 090 ạ.',
      'Mã HS 8507\n60.90 ạ.',
    ]) {
      const r = verifyGroundedReply(hsMsg, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn HS chưa có chứng cứ: ${hsMsg}`);
      assert.match(r.reason, /^hs:/);
      assert.equal(verifyGroundedReply(hsMsg, { evidence: ['8507.60.90'] }).ok, true, `Phải duyệt khi có chứng cứ: ${hsMsg}`);
    }

    const mdTable = verifyGroundedReply('| 1000 | 2000 |', { evidence: [] });
    assert.equal(mdTable.ok, true);
    assert.equal(mdTable.addedDisclaimer, false);

    for (const okMsg of [
      'Nhóm sản phẩm hỗ trợ từ 08:00–17:30 ạ.',
      'Nhóm máy công nghiệp áp dụng trước 01.07.26 ạ.',
      'Mức 1 bảng chi tiết kèm theo.',
    ]) {
      assert.equal(verifyGroundedReply(okMsg, { evidence: [] }).ok, true, `Phải cho qua: ${okMsg}`);
    }
  });

  it('4) core/quyen-tool-policy.js: FX_TAIL_NO, BANK_NEG, [van-phong] & đồng bộ SHTT', () => {
    const fxNote = ALL_KB_NOTES.find((n) => n.startsWith('[thanh-toan-chinh-ngach-vnd-usd]'));
    const officeNote = ALL_KB_NOTES.find((n) => n.startsWith('[van-phong]'));

    assert.equal(qTokens('báo giá tệ giúp em ạ').has('rmb_te'), true);
    assert.equal(qTokens('báo giá tệ giúp em ạ').has('gia_rmb'), true);
    assert.equal(isOffTopicNote(fxNote, 'báo giá tệ giúp em ạ'), false);

    assert.equal(qTokens('báo giá tệ hôm nay giúp em với ạ').has('rmb_te'), false);
    assert.equal(isOffTopicNote(fxNote, 'báo giá tệ hôm nay giúp em với ạ'), true);

    assert.equal(qTokens('giá tệ hôm nay hơi cao').has('rmb_te'), false);
    assert.equal(qTokens('giá tệ hôm nay hơi cao').has('gia_rmb'), false);
    assert.equal(isOffTopicNote(fxNote, 'giá tệ hôm nay hơi cao'), true);
    assert.equal(/VND\/USD|RMB|chợ đen/i.test(buildSafeFallbackFromTraces([], { userText: 'giá tệ hôm nay hơi cao', knowledgeNotes: ALL_KB_NOTES })), false);

    assert.equal(isOffTopicNote(fxNote, 'Thanh toán chẳng phải qua ngân hàng'), false);
    assert.equal(isOffTopicNote(fxNote, 'Chuyển tiền đừng qua ngân hàng'), false);

    for (const offQ of [
      'có kho ở Hà Nội không',
      'liên hệ qua kênh nào',
      'thứ 7/chủ nhật bên mình có làm việc không',
    ]) {
      assert.equal(isOffTopicNote(officeNote, offQ), false, `Phải giữ [van-phong] cho: ${offQ}`);
    }

    for (const shttQ of [
      'loa giả', 'tai nghe Apple giả', 'tui gia', 'áo sơ mi giả',
      'giày thể thao giả', 'kính cận giả', 'vali giả', 'son giả', 'giay gia',
    ]) {
      assert.equal(isOffTopicNote('[shtt-oem-2026]', shttQ), false, `Phải giữ SHTT cho: ${shttQ}`);
    }
    for (const safeShtt of ['túi giả da', 'túi giá rẻ']) {
      assert.equal(isOffTopicNote('[shtt-oem-2026]', safeShtt), true, `Phải loại SHTT cho: ${safeShtt}`);
    }
  });

  it('5) packs/cskh/router.js: SHTT mở rộng, 3M PPE vs kích thước, phủ định NH & loại than phiền giá tệ', () => {
    for (const shttQ of [
      'loa giả', 'tai nghe Apple giả', 'tui gia', 'áo sơ mi giả',
      'giày thể thao giả', 'kính cận giả', 'vali giả', 'son giả', 'giay gia',
      'đặt làm mũ bảo hiểm 3m', 'mua sỉ phụ kiện 3m', 'Băng keo 3M giá sỉ',
    ]) {
      assert.equal(classifySpecialXnk(shttQ), 'shtt-prohibited', `Phải chặn SHTT: ${shttQ}`);
      assert.equal(routeCskh({ text: shttQ }, {})?.intent, 'shtt-prohibited', `routeCskh phải chặn SHTT: ${shttQ}`);
    }

    for (const safe of [
      'túi giả da',
      'túi giá rẻ',
      'đặt làm bàn 3M',
      'đặt làm thanh nhôm định hình 3M',
      'đặt làm tấm vách ngăn chống cháy 3M',
      'giá tệ hôm nay hơi cao',
    ]) {
      assert.equal(classifySpecialXnk(safe), null, `Không được chặn oan: ${safe}`);
      assert.notEqual(routeCskh({ text: safe }, {})?.intent, 'shtt-prohibited');
    }

    for (const legalQ of [
      'Thanh toán chẳng phải qua ngân hàng',
      'Chuyển tiền đừng qua ngân hàng',
    ]) {
      assert.equal(classifySpecialXnk(legalQ), 'legal', `Phải về legal: ${legalQ}`);
      assert.equal(routeCskh({ text: legalQ }, {}), null, `routeCskh phải trả null về hs_agent: ${legalQ}`);
    }

    const t0 = performance.now();
    for (const s of ['đặt làm tấm vách ngăn chống cháy 3M ', 'Thanh toán chẳng phải qua ngân hàng ', 'tai nghe Apple giả ']) {
      classifySpecialXnk(s.repeat(200));
    }
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên router.js');
  });

  it('6) Giới hạn số dòng & vị trí export (<= 229, <= 109, <= 218)', () => {
    const countLines = (rel) => {
      const raw = readFileSync(join(ROOT, rel), 'utf8');
      return raw.split('\n').length - (raw.endsWith('\n') ? 1 : 0);
    };
    assert.ok(countLines('core/quyen-tool-policy.js') <= 229);
    assert.ok(countLines('core/text.js') <= 109);
    assert.ok(countLines('packs/cskh/router.js') <= 218);

    const rLines = readFileSync(join(ROOT, 'packs/cskh/router.js'), 'utf8').split('\n');
    assert.match(rLines[6], /^export const BRANDS =/);
    assert.match(rLines[8], /^export const SHTT_ITEMS =/);
    assert.ok(BRANDS.includes('3m') && SHTT_ITEMS.includes('loa') && SHTT_ITEMS.includes('son'));
  });
});
