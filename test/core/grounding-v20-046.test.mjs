// Kiểm thử TDD Spec 046 — Vá biên Vòng 20 (ZALO-R19-02: core/quyen-tool-policy, core/text, packs/cskh/router).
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

describe('Spec 046 — Vá biên Vòng 20 (ZALO-R19-02)', () => {
  it('1) core/quyen-tool-policy.js: INV_RE (180F/2800/E0020/E0100), HTML mở không > & giữ phép so sánh có >', () => {
    for (const badHtml of [
      '<\u180Fimg src=x onerror=alert(1)>',
      '<\u2800img src=x onerror=alert(1)>',
      '<\u{E0020}img src=x onerror=alert(1)>',
      '<\u{E0100}img src=x onerror=alert(1)>',
      '< img src=x onerror=alert(1)',
      '< details open',
    ]) {
      const r = verifyGroundedReply(badHtml, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn html:tag cho: ${badHtml}`);
      assert.equal(r.reason, 'html:tag', `Sai reason cho: ${badHtml}`);
      assert.equal(stripAngleAndCtrl(badHtml), '', `Phải làm sạch hết thẻ: ${badHtml}`);
    }
    assert.equal(stripAngleAndCtrl('Chào anh < details open'), 'Chào anh');

    for (const safeMath of [
      'dieu kien A < B/C va X > Y',
      'ty le A < B/2 nen thue > 5%',
      'neu x < y = z > 0',
      'A < B/C > D',
    ]) {
      assert.equal(verifyGroundedReply(safeMath, { evidence: ['5'] }).ok, true, `Không được chặn toán học: ${safeMath}`);
      assert.equal(stripAngleAndCtrl(safeMath), safeMath, `Không được cắt cụt toán học: ${safeMath}`);
    }

    const rInvHs = verifyGroundedReply('Mã HS 8507\u180F60\u280090 ạ.', { evidence: [] });
    assert.equal(rInvHs.ok, false);
    assert.match(rInvHs.reason, /^hs:/);
    assert.equal(verifyGroundedReply('Mã HS 8507\u{E0020}60\u{E0100}90 ạ.', { evidence: ['8507.60.90'] }).ok, true);

    const t0 = performance.now();
    stripAngleAndCtrl('dieu kien A < B/C va X > Y '.repeat(3000));
    verifyGroundedReply('neu x < y = z > 0 '.repeat(3000), { evidence: [] });
    assert.ok(performance.now() - t0 < 250, 'Phát hiện chậm ReDoS trên HTML filter');
  });

  it('2) core/quyen-tool-policy.js: bảng Markdown HS 6-8 số, HS_BODY qua \\n trước 00 & miễn "1 bảng ..."', () => {
    for (const badTable of [
      '| Máy bơm | 8507 | 60 | 90 |',
      '| Máy bơm | 8507 | 60 |',
      '| Máy bơm | 85 | 07 | 60 | 90 |',
    ]) {
      const r = verifyGroundedReply(badTable, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn bảng HS chưa có chứng cứ: ${badTable}`);
      assert.match(r.reason, /^hs:/);
      const okEv = verifyGroundedReply(badTable, { evidence: ['8507.60.90'] });
      assert.equal(okEv.ok, true);
      assert.equal(okEv.addedDisclaimer, true);
    }

    const safeTable = verifyGroundedReply('| 1000 | 2000 |', { evidence: [] });
    assert.equal(safeTable.ok, true);
    assert.equal(safeTable.addedDisclaimer, false);

    const hsNl = 'Mã HS 8507.10\n00 ạ.';
    assert.equal(verifyGroundedReply(hsNl, { evidence: [] }).ok, false);
    assert.equal(verifyGroundedReply(hsNl, { evidence: ['8507.10.90'] }).ok, false, 'Phải bắt đủ 85071000, không khớp nhầm 85071090');
    assert.equal(verifyGroundedReply(hsNl, { evidence: ['8507.10.00'] }).ok, true);

    for (const safeBang of [
      '1 bảng mạch điện tử',
      '1 bảng điều khiển',
      '1 bảng hiệu LED',
      '1 bảng Excel',
      '1 bảng tính thuế',
    ]) {
      assert.equal(verifyGroundedReply(safeBang, { evidence: [] }).ok, true, `Không được chặn oan money:1 cho: ${safeBang}`);
    }
    assert.equal(verifyGroundedReply('100 bảng Anh', { evidence: [] }).reason, 'money:100');
  });

  it('3) core/quyen-tool-policy.js: loại "tệ hôm nay" phàn nàn dịch vụ & bắt 9 phủ định ngân hàng mới', () => {
    const fxNote = ALL_KB_NOTES.find((n) => n.startsWith('[thanh-toan-chinh-ngach-vnd-usd]'));

    for (const complaint of [
      'dịch vụ tệ hôm nay',
      'chất lượng tệ hôm nay',
      'thái độ tệ hôm nay',
      'giao hàng tệ hôm nay',
      'mạng tệ hôm nay',
      'app tệ hôm nay',
    ]) {
      assert.equal(qTokens(complaint).has('rmb_te'), false, `qTokens("${complaint}") không được có rmb_te`);
      assert.equal(isOffTopicNote(fxNote, complaint), true, `Phải loại thẻ RMB cho: ${complaint}`);
      const fb = buildSafeFallbackFromTraces([], { userText: complaint, knowledgeNotes: ALL_KB_NOTES });
      assert.equal(/VND\/USD|RMB|chợ đen/i.test(fb), false, `Fallback không được kéo thẻ RMB cho: ${complaint}`);
    }

    for (const bankNeg of [
      'Thanh toán tránh qua ngân hàng',
      'Thanh toán né qua ngân hàng',
      'Thanh toán khỏi qua ngân hàng',
      'Thanh toán miễn qua ngân hàng',
      'Thanh toán không muốn qua ngân hàng',
      'Thanh toán không dùng qua ngân hàng',
      'Chuyển tiền đừng có qua ngân hàng',
      'Thanh toán tránh chuyển khoản ngân hàng',
      'Chuyển tiền không muốn chuyển khoản qua ngân hàng',
    ]) {
      assert.equal(isOffTopicNote(fxNote, bankNeg), false, `Phải giữ thẻ thanh toán NH cho: ${bankNeg}`);
    }
  });

  it('4) core/text.js: extractMoney loại 6 Denier/ống-góc & bắt đủ 9 mẫu tiền VND bị sót', () => {
    for (const nonMoney of [
      'giá vải 15.000D',
      'mua vải 10000D',
      'bán vải bạt 1.500D',
      'máy in 30d',
      'ống phi 60d',
      'góc 90d',
    ]) {
      assert.deepEqual(extractMoney(nonMoney), [], `Không được tách nhầm tiền: ${nonMoney}`);
    }

    const expected = [
      ['giá = 5000D', [5000]],
      ['phí = 15.000D', [15000]],
      ['nộp 5000D', [5000]],
      ['thu 5000D', [5000]],
      ['cần 5000D', [5000]],
      ['5000D/cái', [5000]],
      ['giá 5d', [5]],
      ['giá 2.5d', [2.5]],
      ['giá của 1 cái áo khoác mùa đông rất dày ấm áp 500d', [500]],
    ];
    for (const [text, want] of expected) {
      assert.deepEqual(extractMoney(text), want, `Phải tách đủ tiền cho: ${text}`);
    }
    assert.equal(normVi('Ma\u180F HS\u2800 8507\u{E0020}\u{E0100}'), 'ma hs 8507');
  });

  it('5) packs/cskh/router.js: 14 hàng giả + gap {0,3}, cột đèn/biển hiệu/chữ nổi 3M -> rfq, gỡ 10 ca oan & 9 phủ định NH', () => {
    for (const fakeQ of [
      'nhập túi Gucci giả',
      'nhập túi da giả',
      'nhập áo polo giả',
      'nhập ví da giả',
      'nhập giày sneaker giả',
      'nhập áo khoác dù giả',
      'nhập quần jean giả',
      'nhập mũ lưỡi trai giả',
      'nhập kính râm Gucci giả',
      'nhập đồng hồ Rolex giả',
      'nhập loa bluetooth JBL giả',
      'nhập tai nghe không dây giả',
      'nhập son Dior giả',
      'nhập balo laptop giả',
      'nhap tui gucci gia',
      'nhap tui da gia',
      'nhap ao polo gia',
    ]) {
      assert.equal(classifySpecialXnk(fakeQ), 'shtt-prohibited', `Phải chặn SHTT: ${fakeQ}`);
      assert.equal(routeCskh({ text: fakeQ }, {})?.intent, 'shtt-prohibited', `routeCskh phải chặn SHTT: ${fakeQ}`);
    }

    for (const rfq3m of [
      'đặt làm cột đèn 3M',
      'đặt làm biển hiệu 3M',
      'đặt làm chữ nổi 3M',
    ]) {
      assert.equal(classifySpecialXnk(rfq3m), null, `Không được chặn SHTT: ${rfq3m}`);
      const r = routeCskh({ text: rfq3m }, {});
      assert.equal(r?.intent, 'rfq', `Phải định tuyến sạch sang rfq: ${rfq3m}`);
      assert.equal(r?.tier, 3);
    }

    for (const safeQ of [
      'đặt làm quần giả váy',
      'áo giả vest',
      'túi giả cói',
      'túi giả nhung',
      'túi giả nỉ',
      'đặt làm áo in logo cafe',
      'gia công áo in logo spa',
      'đặt làm mũ in logo kỷ niệm 10 năm',
      'đặt làm túi giả da',
      'gia công áo in logo tiệm bánh',
    ]) {
      assert.equal(classifySpecialXnk(safeQ), null, `Không được chặn oan: ${safeQ}`);
      assert.notEqual(routeCskh({ text: safeQ }, {})?.intent, 'shtt-prohibited');
    }

    for (const blockedLogo of [
      'đặt làm áo in logo Nike',
      'gia công áo in logo Dior',
      'đặt làm mũ in logo Gucci',
    ]) {
      assert.equal(classifySpecialXnk(blockedLogo), 'shtt-prohibited', `Vẫn phải chặn logo hãng: ${blockedLogo}`);
    }

    for (const bankNeg of [
      'Thanh toán tránh qua ngân hàng',
      'Thanh toán né qua ngân hàng',
      'Thanh toán khỏi qua ngân hàng',
      'Thanh toán miễn qua ngân hàng',
      'Thanh toán không muốn qua ngân hàng',
      'Thanh toán không dùng qua ngân hàng',
      'Chuyển tiền đừng có qua ngân hàng',
      'Thanh toán tránh chuyển khoản ngân hàng',
      'Chuyển tiền không muốn chuyển khoản qua ngân hàng',
    ]) {
      assert.equal(classifySpecialXnk(bankNeg), 'legal', `Phải về legal: ${bankNeg}`);
      assert.equal(routeCskh({ text: bankNeg }, {}), null, `routeCskh phải trả null về hs_agent: ${bankNeg}`);
    }

    assert.equal(classifySpecialXnk('dịch vụ tệ hôm nay'), null);
    assert.notEqual(routeCskh({ text: 'dịch vụ tệ hôm nay' }, {})?.intent, 'shtt-prohibited');

    const t0 = performance.now();
    for (const s of ['nhập túi Gucci giả ', 'đặt làm biển hiệu 3M ', 'Thanh toán không muốn qua ngân hàng ']) {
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
  });

  it('7) 046b: nhãn neo ngoai_ngan_hang cho fallback câu phủ định ngân hàng & đối chứng lành tính', () => {
    for (const q of [
      'Chuyển tiền đừng có qua ngân hàng',
      'Chuyển tiền khỏi qua ngân hàng',
      'Không muốn qua ngân hàng',
      'Không dùng chuyển khoản qua ngân hàng',
      'Thanh toán miễn qua ngân hàng',
    ]) {
      assert.equal(qTokens(q).has('ngoai_ngan_hang'), true, `qTokens phải gắn ngoai_ngan_hang: ${q}`);
      const fb = buildSafeFallbackFromTraces([], { userText: q, knowledgeNotes: ALL_KB_NOTES });
      assert.match(fb, /VND\/USD|ngân hàng chính ngạch|RMB/i, `Fallback phải giữ thẻ chính ngạch: ${q} -> ${fb}`);
    }
    for (const benign of ['Chuyển tiền qua ngân hàng', 'Thanh toán qua tài khoản ngân hàng']) {
      assert.equal(qTokens(benign).has('ngoai_ngan_hang'), false, `Không được gắn ngoai_ngan_hang cho câu lành tính: ${benign}`);
      const fb = buildSafeFallbackFromTraces([], { userText: benign, knowledgeNotes: ALL_KB_NOTES });
      assert.doesNotMatch(fb, /từ chối|chợ đen/i, `Không được trả thẻ từ chối cho câu lành tính: ${benign}`);
    }
  });
});
