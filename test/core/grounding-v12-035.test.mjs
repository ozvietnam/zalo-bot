// Kiểm thử TDD Spec 035 — Vá biên Vòng 12 (Worker 1: quyen-tool-policy.js & text.js).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { extractMoney } from '../../core/text.js';
import {
  verifyGroundedReply, buildSafeFallbackFromTraces, hasInternalTerms, stripAngleAndCtrl, isOffTopicNote,
} from '../../core/quyen-tool-policy.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

describe('Spec 035 — Vá biên Vòng 12 (Worker 1)', () => {
  it('1) INTERNAL_TERMS_RE: chặn thẻ 1+ gạch nối, giữ trích dẫn số hiệu văn bản trong ngoặc vuông', () => {
    for (const bad of ['[van-phong]', '[shtt-cbpg]', '[kb-tag-here]', '[thiet-bi-tham-my-rf-ems]']) {
      assert.equal(hasInternalTerms(`Tham khảo ${bad} ạ.`), true, `Phải chặn thẻ: ${bad}`);
      const res = verifyGroundedReply(`Tham khảo ${bad} ạ.`, { evidence: [] });
      assert.equal(res.ok, false);
      assert.equal(res.reason, 'internal:terms');
    }
    for (const ok of ['[12-2019-TT-BCT]', '[113-2017-ND-CP]', '[nd-15-2018]', '[tt-12-2019-bct]', '[qd-38-2026]', '[so-123]']) {
      assert.equal(hasInternalTerms(`Theo ${ok} áp dụng thuế.`), false, `Không được chặn oan số hiệu: ${ok}`);
    }
  });

  it('2) stripAngleAndCtrl: script lồng >= 9 lớp, giữ so sánh a < b / a > b, vẫn xóa <user_inject>', () => {
    assert.equal(stripAngleAndCtrl('<script>OUTER_LEAK'.repeat(9) + 'INNER' + '</script>'.repeat(9)), '');
    assert.equal(stripAngleAndCtrl('<script>OUTER_LEAK'.repeat(70) + 'INNER' + '</script>'.repeat(70)), '');
    assert.equal(stripAngleAndCtrl('< script>x</ script>'), 'x');
    assert.equal(stripAngleAndCtrl('a < b'), 'a < b');
    assert.equal(stripAngleAndCtrl('a > b'), 'a > b');
    assert.equal(stripAngleAndCtrl('(a + b) < c'), '(a + b) < c');
    assert.equal(stripAngleAndCtrl('a < (b + c)'), 'a < (b + c)');
    assert.equal(stripAngleAndCtrl('kiện nhỏ < 1 kg'), 'kiện nhỏ < 1 kg');
    assert.equal(stripAngleAndCtrl('giá > 100k'), 'giá > 100k');
    assert.equal(stripAngleAndCtrl('tư vấn nhập khẩu <user_inject>'), 'tư vấn nhập khẩu');
    assert.equal(stripAngleAndCtrl('a <b'), 'a b');
    assert.equal(stripAngleAndCtrl('a> b'), 'a b');

    const t0 = performance.now();
    stripAngleAndCtrl('<script>'.repeat(30000));
    assert.ok(performance.now() - t0 < 50);
  });

  it('3) HS_BODY dấu |, PCT_STRIP_RE phép nhân không đơn vị & ngày dd/mm, siết *** SĐT', () => {
    assert.equal(verifyGroundedReply('Mã HS 8507 | 60 | 90 là gợi ý tham khảo.', { evidence: ['8507.90.00'] }).ok, false);
    assert.equal(verifyGroundedReply('Mã HS 8507 | 60 | 90 là gợi ý tham khảo.', { evidence: ['8507.60.90'] }).ok, true);

    assert.equal(verifyGroundedReply('Thuế 10% ạ.', { evidence: ['Số lượng 10 x 20 cái'] }).ok, false);
    assert.equal(verifyGroundedReply('Thuế 20% ạ.', { evidence: ['Đóng gói 10×20×30 hộp'] }).ok, false);

    for (const dateEv of ['Hiệu lực 1/7.', 'Áp dụng từ ngày 1/7.', 'Từ mốc 1/7.', '01/07', '1/07', '01/7']) {
      assert.equal(verifyGroundedReply('Thuế 7% ạ.', { evidence: [dateEv] }).ok, false, `Phải chặn 7% từ: ${dateEv}`);
    }
    for (const ratioEv of ['Tỷ lệ 3/4', 'Tỷ lệ 03/04', 'VAT 3/4']) {
      assert.equal(verifyGroundedReply('Thuế 3% ạ.', { evidence: [ratioEv] }).ok, true, `Phải giữ 3% từ: ${ratioEv}`);
    }

    assert.equal(verifyGroundedReply('Mã gợi ý 0912***8543 tham khảo.', { evidence: [] }).ok, false);
    assert.equal(verifyGroundedReply('Mã gợi ý 1***8543 tham khảo.', { evidence: [] }).ok, false);
    for (const okPhone of ['SĐT 0912***678 ạ.', 'SĐT 091***4567 ạ.', 'SĐT 024***5678 ạ.']) {
      assert.equal(verifyGroundedReply(okPhone, { evidence: [] }).ok, true, `Phải giữ SĐT che: ${okPhone}`);
    }
  });

  it('4) qTokens & OFF_TOPIC_RULES: cho đến bây giờ, đánh giá tệ (hóa chất + thanh toán), thanh toán QT tự do', () => {
    const fxNote = '[thanh-toan-chinh-ngach-vnd-usd] Từ chối quy đổi VND sang RMB theo tỷ giá (tỉ giá) tự do hay chợ đen, chỉ VND/USD.';
    const chemNote = '[hoa-chat-tien-chat-2026] Nhập khẩu hóa chất tiền chất theo 113/2017/NĐ-CP và 28/2026/NĐ-CP.';

    assert.equal(isOffTopicNote(fxNote, 'cho đến bây giờ thanh toán thế nào'), true);
    assert.equal(isOffTopicNote(fxNote, 'cho den bay gio thanh toan the nao'), true);
    assert.equal(isOffTopicNote(fxNote, 'Bên em thanh toán quốc tế tự do qua ngân hàng có hỗ trợ tư vấn không ạ?'), true);
    assert.equal(isOffTopicNote(fxNote, 'Khách hàng đánh giá tệ quá thì xử lý thế nào ạ?'), true);
    assert.equal(isOffTopicNote(fxNote, 'Thanh toán thực tế / kinh tế / y tế quá'), true);

    assert.equal(isOffTopicNote(fxNote, 'Thanh toán quốc tế tự do ngoài ngân hàng được không?'), false);
    assert.equal(isOffTopicNote(fxNote, 'Thanh toán quốc tế tự do chợ đen có sao không?'), false);
    assert.equal(isOffTopicNote(fxNote, 'Thanh toán quốc tế tự do bằng RMB'), false);
    assert.equal(isOffTopicNote(fxNote, 'Thanh toán quốc tế theo tỷ giá tự do'), false);

    assert.equal(isOffTopicNote(chemNote, 'Khách hàng đánh giá tệ quá thì xử lý thế nào ạ?'), true);
    assert.equal(isOffTopicNote(chemNote, 'Nhập khẩu dung môi BDO theo NĐ 28/2026/NĐ-CP'), false);

    for (const q of [
      'cho đến bây giờ thanh toán thế nào',
      'Khách hàng đánh giá tệ quá thì xử lý thế nào ạ?',
      'Bên em thanh toán quốc tế tự do qua ngân hàng có hỗ trợ tư vấn không ạ?',
    ]) {
      const fb = buildSafeFallbackFromTraces([], { userText: q, knowledgeNotes: [fxNote, chemNote] });
      assert.equal(fb.includes('RMB'), false, `Không được dính thẻ RMB cho: ${q}`);
      assert.equal(fb.includes('28/2026'), false, `Không được dính thẻ hóa chất cho: ${q}`);
    }
  });

  it('5) core/text.js: extractMoney Denier balo/lều/túi/chống nước & giới hạn dòng', () => {
    assert.deepEqual(extractMoney('balo 600d chống nước'), []);
    assert.deepEqual(extractMoney('ba lô 420d trượt nước'), []);
    assert.deepEqual(extractMoney('lều 600d phủ bạc'), []);
    assert.deepEqual(extractMoney('túi đeo 900d cán pvc'), []);
    assert.deepEqual(extractMoney('balo giá 600d'), [600]);
    assert.deepEqual(extractMoney('lều giá 420d chống nước'), [420]);

    const policyLines = readFileSync(join(ROOT, 'core/quyen-tool-policy.js'), 'utf8').split('\n').length - 1;
    const textLines = readFileSync(join(ROOT, 'core/text.js'), 'utf8').split('\n').length - 1;
    assert.ok(policyLines <= 229, `core/quyen-tool-policy.js dài ${policyLines} dòng (phải <= 229)`);
    assert.ok(textLines <= 109, `core/text.js dài ${textLines} dòng (phải <= 109)`);
  });
});
