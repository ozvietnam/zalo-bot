// Kiểm thử TDD Spec 036 — Vá biên Vòng 13 (Worker 1: quyen-tool-policy.js & text.js).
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
const KB_PATH = join(ROOT, 'core', 'knowledge', 'oz-tri-thuc-co-so.json');
const ALL_KB_NOTES = JSON.parse(readFileSync(KB_PATH, 'utf8')).theTriThuc
  .map((c) => `[${c.chuDe}] ${c.tieuDe}: ${c.noiDung}`);

describe('Spec 036 — Vá biên Vòng 13 (Worker 1)', () => {
  it('A) ZALO-R12-02(1): chặn rò KB 0-LLM "Giá 1 tệ", "Bao nhiêu tiền", "hỗ trợ đến khi nào" & giữ nguyên câu loại trừ', () => {
    const fb1Te = buildSafeFallbackFromTraces([], { userText: 'Giá 1 tệ', knowledgeNotes: ALL_KB_NOTES });
    assert.match(fb1Te, /VND\/USD|RMB/);
    assert.equal(/39\/2015|167\/2025|invoice|thực tế/i.test(fb1Te), false, `Rò thẻ tri-gia-hq-lcl: ${fb1Te}`);

    for (const fxQ of ['1 tệ', 'nhân dân tệ', 'nhan dan te', 'giá tệ', 'gia te', '500 rmb', '100 cny', '200 ndt']) {
      const fb = buildSafeFallbackFromTraces([], { userText: fxQ, knowledgeNotes: ALL_KB_NOTES });
      assert.match(fb, /VND\/USD/, `Phải chọn đúng thẻ thanh toán VND/USD cho: ${fxQ}`);
    }

    for (const vagueQ of ['Bao nhiêu tiền', 'hỗ trợ đến khi nào']) {
      const fb = buildSafeFallbackFromTraces([], { userText: vagueQ, knowledgeNotes: ALL_KB_NOTES });
      assert.match(fb, /chưa có đủ dữ liệu/, `Không được rò thẻ KB 1-token cho "${vagueQ}": ${fb}`);
    }

    for (const negQ of ['Báo giá tệ hôm nay vậy shop', 'đánh giá tệ quá', 'cho đến bây giờ']) {
      const fb = buildSafeFallbackFromTraces([], { userText: negQ, knowledgeNotes: ALL_KB_NOTES });
      assert.equal(/VND\/USD|RMB|chợ đen/i.test(fb), false, `Không được biến thành rmb_te cho: ${negQ}`);
    }

    const triGiaNote = ALL_KB_NOTES.find((n) => n.startsWith('[tri-gia-hq-lcl]'));
    const ktclNote = ALL_KB_NOTES.find((n) => n.startsWith('[ktcl-tien-hau-kiem]'));
    const vatNote = ALL_KB_NOTES.find((n) => n.startsWith('[vat-giam-8-2026]'));
    assert.equal(isOffTopicNote(triGiaNote, 'Giá 1 tệ'), true);
    assert.equal(isOffTopicNote(triGiaNote, 'LCL local charge CFS THC tính trị giá 167/2025'), false);
    assert.equal(isOffTopicNote(ktclNote, 'Bao nhiêu tiền'), true);
    assert.equal(isOffTopicNote(ktclNote, 'đồ chơi 9503 tiền kiểm hay hậu kiểm theo 37/2026'), false);
    assert.equal(isOffTopicNote(vatNote, 'hỗ trợ đến khi nào'), true);
    assert.equal(isOffTopicNote(vatNote, 'hàng này VAT 8% hay 10% theo 174/2025'), false);
    assert.equal(isOffTopicNote(vatNote, 'mặt hàng này giảm 8% không'), false);

    // Anchor 1-token được phép khớp; non-anchor 1-token bị chặn
    const fbAnchor = buildSafeFallbackFromTraces([], { userText: 'vnaccs', knowledgeNotes: ALL_KB_NOTES });
    assert.match(fbAnchor, /VNACCS/i);
    const fbNonAnchor = buildSafeFallbackFromTraces([], { userText: 'thực tế', knowledgeNotes: [triGiaNote] });
    assert.match(fbNonAnchor, /chưa có đủ dữ liệu/);
  });

  it('B) ZALO-R12-02(3): INTERNAL_TERMS_RE giữ ký hiệu tiêu chuẩn/văn bản & stripAngleAndCtrl trích dẫn/lồng/so sánh', () => {
    for (const ok of ['[QCVN-101]', '[TCVN-1234]', '[ISO-9001]', '[UN-3480]', '[nd-cp-174]', '[12-2019-TT-BCT]']) {
      assert.equal(hasInternalTerms(`Áp dụng theo ${ok} ạ.`), false, `Không được chặn oan: ${ok}`);
    }
    for (const bad of ['[van-phong]', '[shtt-cbpg]', '[tri-gia-hq-lcl]', '[kb-tag-here]']) {
      assert.equal(hasInternalTerms(`Tham khảo ${bad} ạ.`), true, `Phải chặn thẻ nội bộ: ${bad}`);
    }

    assert.equal(stripAngleAndCtrl('<script title="<">SECRET_PAYLOAD</script>'), '');
    assert.equal(stripAngleAndCtrl('<script title=">">SECRET</script>'), '');
    assert.equal(stripAngleAndCtrl('<script>SECRET</script foo="bar">'), '');
    assert.equal(stripAngleAndCtrl('< script>x</ script>'), 'x');
    assert.equal(stripAngleAndCtrl('<script>OUTER_LEAK'.repeat(9) + 'INNER' + '</script>'.repeat(9)), '');
    assert.equal(stripAngleAndCtrl('tư vấn <user_inject>'), 'tư vấn');
    assert.equal(stripAngleAndCtrl('a <b'), 'a b');
    assert.equal(stripAngleAndCtrl('a> b'), 'a b');

    assert.equal(stripAngleAndCtrl('a < b'), 'a < b');
    assert.equal(stripAngleAndCtrl('a > b'), 'a > b');
    assert.equal(stripAngleAndCtrl('a < b > c'), 'a < b > c');
    assert.equal(stripAngleAndCtrl('(a + b) < c'), '(a + b) < c');
    assert.equal(stripAngleAndCtrl('a < (b + c)'), 'a < (b + c)');
    assert.equal(stripAngleAndCtrl('kiện nhỏ < 1 kg'), 'kiện nhỏ < 1 kg');
    assert.equal(stripAngleAndCtrl('giá > 100k'), 'giá > 100k');
    assert.equal(stripAngleAndCtrl('<= 24.000 BTU, >= 3 năm'), '≤ 24.000 BTU, ≥ 3 năm');

    const t0 = performance.now();
    stripAngleAndCtrl('<script>'.repeat(30000));
    stripAngleAndCtrl('<script "'.repeat(30000));
    assert.ok(performance.now() - t0 < 50);
  });

  it('C) ZALO-R12-05(1..3): HS_BODY 2+2+2(+2) & khoảng trắng, 0912***8543, PCT_STRIP_RE * đơn & ngày dd/mm trơ', () => {
    for (const hs of ['8507   |   60   |   90', '85.07.60.90', '85 | 07 | 60 | 90']) {
      assert.equal(verifyGroundedReply(`Mã HS ${hs} là gợi ý tham khảo.`, { evidence: ['8507.90.00'] }).ok, false, `Phải chặn HS sai: ${hs}`);
      assert.equal(verifyGroundedReply(`Mã HS ${hs} là gợi ý tham khảo.`, { evidence: ['8507.60.90'] }).ok, true, `Phải duyệt HS đúng: ${hs}`);
    }
    assert.equal(verifyGroundedReply('Mốc 2026-07-01 và 01.07.2026 lúc 12:30:00 ạ.', { evidence: [] }).ok, true);

    assert.equal(verifyGroundedReply('Liên hệ SĐT 0912***8543 ạ.', { evidence: [] }).ok, true);
    assert.equal(verifyGroundedReply('0912***8543', { evidence: [] }).ok, true);
    const rMaskHs = verifyGroundedReply('Mã gợi ý 0912***8543 tham khảo.', { evidence: [] });
    assert.equal(rMaskHs.ok, false);
    assert.equal(rMaskHs.reason, 'hs:8543');

    assert.equal(verifyGroundedReply('Thuế 10% ạ.', { evidence: ['Kích thước 10 * 20'] }).ok, false);
    assert.equal(verifyGroundedReply('Thuế 20% ạ.', { evidence: ['Kích thước 10 * 20'] }).ok, false);
    assert.equal(verifyGroundedReply('Áp dụng ***8%*** và 2**3.', { evidence: ['8%', '2', '3'] }).ok, true);
    assert.equal(verifyGroundedReply('Kết quả 2% và 3%.', { evidence: ['Giá trị 2**3'] }).ok, true);

    assert.equal(verifyGroundedReply('Thuế 7% ạ.', { evidence: ['1/7'] }).ok, false);
    assert.equal(verifyGroundedReply('Thuế 1% ạ.', { evidence: ['1/7'] }).ok, false);
    for (const ratioEv of ['Tỉ lệ 03/04', 'Tỉ lệ 3/4', 'VAT 3/4', 'taxVat: 8/10']) {
      const m = ratioEv.match(/(\d+)\/(\d+)/);
      assert.equal(verifyGroundedReply(`Mức ${Number(m[1])}% và ${Number(m[2])}% ạ.`, { evidence: [ratioEv] }).ok, true, `Phải giữ số từ: ${ratioEv}`);
    }
  });

  it('D) ZALO-R12-05(4): DENIER_VOCAB mở rộng & giới hạn số dòng', () => {
    assert.deepEqual(extractMoney('vali 600d'), []);
    assert.deepEqual(extractMoney('va li 600d'), []);
    assert.deepEqual(extractMoney('túi 600d giá 250k'), [250000]);
    assert.deepEqual(extractMoney('vỏ ghế 600d'), []);
    assert.deepEqual(extractMoney('ghế xếp 600d'), []);
    assert.deepEqual(extractMoney('áo khoác 420d'), []);
    assert.deepEqual(extractMoney('tạp dề 600d'), []);
    assert.deepEqual(extractMoney('vali giá 600d'), [600]);
    assert.deepEqual(extractMoney('túi giá 600d'), [600]);
    assert.deepEqual(extractMoney('vải bố, giá 600d'), [600]);

    const policyLines = readFileSync(join(ROOT, 'core/quyen-tool-policy.js'), 'utf8').split('\n').length - 1;
    const textLines = readFileSync(join(ROOT, 'core/text.js'), 'utf8').split('\n').length - 1;
    assert.ok(policyLines <= 229, `core/quyen-tool-policy.js dài ${policyLines} dòng (phải <= 229)`);
    assert.ok(textLines <= 109, `core/text.js dài ${textLines} dòng (phải <= 109)`);
  });
});
