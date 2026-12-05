// Kiểm thử TDD Spec 039 — Vá toàn diện Vòng 15 (ZALO-R14-01.1, 01.2, 01.3, 02.4, 05.1, 05.2).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createKnowledgeHub, normHub } from '../../core/knowledge-hub.js';
import { extractMoney } from '../../core/text.js';
import {
  verifyGroundedReply, buildSafeFallbackFromTraces, stripAngleAndCtrl, isOffTopicNote, qTokens,
} from '../../core/quyen-tool-policy.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const KB_PATH = join(ROOT, 'core', 'knowledge', 'oz-tri-thuc-co-so.json');
const ALL_KB_NOTES = JSON.parse(readFileSync(KB_PATH, 'utf8')).theTriThuc
  .map((c) => `[${c.chuDe}] ${c.tieuDe}: ${c.noiDung}`);

describe('Spec 039 — Vá toàn diện Vòng 15 (knowledge-hub, quyen-tool-policy, text)', () => {
  it('1) ZALO-R14-01.1: % thập phân trong normHub / qTokens / isOffTopicNote không dính 5pct', () => {
    assert.equal(normHub('thuế 8.5%'), 'thue 8_5pct');
    assert.equal(normHub('thuế 8%'), 'thue 8pct');
    assert.equal(normHub('VAT 5%'), 'vat 5pct');

    const qt85 = qTokens('thuế 8.5%');
    assert.equal(qt85.has('5pct'), false, 'qTokens("thuế 8.5%") không được chứa 5pct');
    assert.equal(qt85.has('8_5pct'), true, 'qTokens("thuế 8.5%") phải chứa 8_5pct');
    assert.equal(qTokens('thuế 8%').has('8pct'), true);
    assert.equal(qTokens('VAT 5%').has('5pct'), true);

    const fb = buildSafeFallbackFromTraces([], { userText: 'thuế 8.5%', knowledgeNotes: ALL_KB_NOTES });
    assert.equal(/9018|9019|rf\/ems|tbyt loại b|vat\)?\s*5%/i.test(fb), false, `Không được kéo thẻ VAT 5% cho "thuế 8.5%": ${fb}`);

    const rfNote = ALL_KB_NOTES.find((n) => n.startsWith('[thiet-bi-tham-my-rf-ems]'));
    const spo2Note = ALL_KB_NOTES.find((n) => n.startsWith('[thiet-bi-y-te-loai-b]'));
    assert.equal(isOffTopicNote(rfNote, 'thuế 8.5%'), true);
    assert.equal(isOffTopicNote(spo2Note, 'thuế 8.5%'), true);
  });

  it('2) ZALO-R14-01.2: quy tắc [che-tai-nd169] trong OFF_TOPIC_RULES', () => {
    const nd169Note = ALL_KB_NOTES.find((n) => n.startsWith('[che-tai-nd169]'));
    assert.equal(isOffTopicNote(nd169Note, 'chuyển tiền tự do qua tài khoản ngân hàng'), true);
    assert.equal(isOffTopicNote(nd169Note, 'khai sai mã HS bị phạt theo 169/2026 không'), false);
    // Không làm hỏng thẻ khác có nhắc 169/2026/NĐ-CP
    const triGiaNote = ALL_KB_NOTES.find((n) => n.startsWith('[tri-gia-hq-lcl]'));
    const shttOem = ALL_KB_NOTES.find((n) => n.startsWith('[shtt-oem-2026]'));
    assert.equal(isOffTopicNote(triGiaNote, 'LCL local charge CFS THC tính trị giá 167/2025'), false);
    assert.equal(isOffTopicNote(shttOem, 'Đặt làm áo thun in logo Dior cho shop'), false);
  });

  it('3) ZALO-R14-01.3: than phiền sao vậy/quá vậy, ko qua ngân hàng, chuyển khoản ngân hàng, hàng giả rẻ & BRANDS', () => {
    const fxNote = ALL_KB_NOTES.find((n) => n.startsWith('[thanh-toan-chinh-ngach-vnd-usd]'));
    assert.equal(isOffTopicNote(fxNote, 'báo giá tệ hôm nay sao vậy'), true);
    const fbBad = buildSafeFallbackFromTraces([], { userText: 'báo giá tệ hôm nay sao vậy', knowledgeNotes: ALL_KB_NOTES });
    assert.equal(/VND\/USD|RMB|chợ đen/i.test(fbBad), false, `Không được kéo RMB cho "báo giá tệ hôm nay sao vậy": ${fbBad}`);
    assert.equal(isOffTopicNote(fxNote, 'Báo giá tệ hôm nay'), false);
    assert.match(buildSafeFallbackFromTraces([], { userText: 'Báo giá tệ hôm nay', knowledgeNotes: ALL_KB_NOTES }), /VND\/USD|RMB/);

    assert.equal(isOffTopicNote(fxNote, 'Thanh toán tự do bằng chuyển khoản ngân hàng'), true);
    assert.equal(isOffTopicNote(fxNote, 'Chuyển tiền tự do ko qua ngân hàng'), false);

    const shttOem = ALL_KB_NOTES.find((n) => n.startsWith('[shtt-oem-2026]'));
    const shttCbpg = ALL_KB_NOTES.find((n) => n.startsWith('[shtt-cbpg]'));
    assert.equal(isOffTopicNote(shttOem, 'hàng giả rẻ'), false);
    assert.equal(isOffTopicNote(shttCbpg, 'hàng giả rẻ'), false);
    assert.equal(isOffTopicNote(shttOem, 'hàng giá rẻ'), true);
    assert.equal(isOffTopicNote(shttCbpg, 'hang gia re'), true);

    assert.equal(isOffTopicNote(shttOem, 'Đặt làm áo thun in logo trẻ trung Cartier'), false);
    assert.equal(isOffTopicNote(shttOem, 'Đặt làm áo thun in logo phong cách tối giản cho shop'), true);
  });

  it('4) ZALO-R14-02.4: stripAngleAndCtrl (< style>, < script>, \\u0000, >2048 attrs) & verifyGroundedReply html:tag', () => {
    assert.equal(stripAngleAndCtrl('< style>body{background:red}</style> Chào anh ạ.'), 'Chào anh ạ.');
    assert.equal(stripAngleAndCtrl('<style>unclosed_css'), '');
    assert.equal(stripAngleAndCtrl('< script>alert(1)</script> Chào anh'), 'Chào anh');
    assert.equal(stripAngleAndCtrl('<\u0000script>alert(1)</script>'), '');
    assert.equal(stripAngleAndCtrl(`<div title="${'a'.repeat(2100)}">hi</div>`), 'hi');
    assert.equal(stripAngleAndCtrl('a < b > c'), 'a < b > c');
    assert.equal(stripAngleAndCtrl('< 1 kg'), '< 1 kg');
    assert.equal(stripAngleAndCtrl('<= 24.000 BTU'), '≤ 24.000 BTU');

    const t0 = performance.now();
    stripAngleAndCtrl('<div "' + '<b \\"'.repeat(10000) + '>');
    assert.ok(performance.now() - t0 < 250);

    for (const badHtml of [
      '<script>alert(1)</script> Chào anh ạ.',
      '< style>body{background:red}</style> Chào anh ạ.',
      '< script>alert(1)</script> Chào anh',
      '<\u0000script>alert(1)</script>',
    ]) {
      const r = verifyGroundedReply(badHtml, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn raw HTML: ${badHtml}`);
      assert.equal(r.reason, 'html:tag');
    }
    for (const okMath of ['a < b > c ạ.', 'Hàng < 1 kg ạ.', 'Công suất <= 24.000 BTU ạ.']) {
      assert.equal(verifyGroundedReply(okMath, { evidence: [] }).ok, true, `Phải giữ toán học: ${okMath}`);
    }
  });

  it('5) ZALO-R14-05.1: HS_BODY : và ;, ngày dd.mm.yy/dd-mm-yy & SĐT che 4 sao ****', () => {
    for (const hs of ['85:07:60:90', '85;07;60;90']) {
      assert.equal(verifyGroundedReply(`Mã HS ${hs} ạ.`, { evidence: ['8507.90.00'] }).ok, false, `Phải chặn HS sai: ${hs}`);
      assert.equal(verifyGroundedReply(`Mã HS ${hs} ạ.`, { evidence: ['8507.60.90'] }).ok, true, `Phải duyệt HS đúng: ${hs}`);
    }
    assert.equal(verifyGroundedReply('Áp dụng từ ngày 01.07.26 ạ.', { evidence: [] }).ok, true);
    assert.equal(verifyGroundedReply('Áp dụng từ 01-07-26 ạ.', { evidence: [] }).ok, true);
    assert.equal(verifyGroundedReply('Mã HS 01.07.26 ạ.', { evidence: [] }).ok, false);

    assert.equal(verifyGroundedReply('SĐT 0912****8543 ạ.', { evidence: [] }).ok, true);
    const bad4Star = verifyGroundedReply('Mã HS là 0912****8543 tham khảo.', { evidence: [] });
    assert.equal(bad4Star.ok, false);
    assert.equal(bad4Star.reason, 'hs:8543');
  });

  it('6) ZALO-R14-05.2: extractMoney Denier với thu/công, %, dây đai & HAS_PRICE_BEFORE_RE', () => {
    assert.deepEqual(extractMoney('giá áo 500d'), [500]);
    assert.deepEqual(extractMoney('áo thu đông 600d'), []);
    assert.deepEqual(extractMoney('vải công nghiệp 600d'), []);
    assert.deepEqual(extractMoney('áo 100% 600d'), []);
    assert.deepEqual(extractMoney('dây đai 600d'), []);
    assert.deepEqual(extractMoney('vali kéo nhựa dẻo chống va đập 600d'), []);
    assert.deepEqual(extractMoney('túi 600d giá 250k'), [250000]);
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
