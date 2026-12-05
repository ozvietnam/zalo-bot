// Kiểm thử TDD Spec 037 — Vá toàn diện Vòng 14 (ZALO-R13-01, ZALO-R13-02, ZALO-R13-05).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createKnowledgeHub } from '../../core/knowledge-hub.js';
import { extractMoney } from '../../core/text.js';
import {
  verifyGroundedReply, buildSafeFallbackFromTraces, stripAngleAndCtrl, isOffTopicNote,
} from '../../core/quyen-tool-policy.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const KB_PATH = join(ROOT, 'core', 'knowledge', 'oz-tri-thuc-co-so.json');
const ALL_KB_NOTES = JSON.parse(readFileSync(KB_PATH, 'utf8')).theTriThuc
  .map((c) => `[${c.chuDe}] ${c.tieuDe}: ${c.noiDung}`);

describe('Spec 037 — Vá Vòng 14 (knowledge-hub, quyen-tool-policy, text)', () => {
  it('1) ZALO-R13-01a: hub.search chuẩn hóa normHub tìm đúng thẻ cho câu ngắn & số hiệu', () => {
    const hub = createKnowledgeHub({ filePath: KB_PATH });
    try {
      const cases = [
        ['thuế 8%', 'vat-giam-8-2026'],
        ['C/O mẫu E', 'co-mau-e'],
        ['C/O form E', 'co-mau-e'],
        ['37/2026', 'ktcn-nd37'],
        ['đóng gỗ', 'dong-go-bao-hiem'],
        ['kiểm tra', 'ktcn-nd37'],
        ['cho den', 'thanh-toan-chinh-ngach-vnd-usd'],
        ['đổi tệ', 'thanh-toan-chinh-ngach-vnd-usd'],
        ['tệ hôm nay', 'thanh-toan-chinh-ngach-vnd-usd'],
      ];
      for (const [q, expectedTopic] of cases) {
        const hits = hub.search(q, { limit: 3 });
        assert.ok(hits.length >= 1, `hub.search("${q}") không trả kết quả`);
        assert.equal(hits[0].chuDe, expectedTopic, `hub.search("${q}") trả ${hits[0].chuDe} thay vì ${expectedTopic}`);
      }
    } finally {
      hub.close();
    }
  });

  it('2) ZALO-R13-01b: báo giá tệ / đổi tệ / tệ hôm nay / cho den / thanh toán qua ngân hàng & fallback câu ngắn', () => {
    const fxNote = ALL_KB_NOTES.find((n) => n.startsWith('[thanh-toan-chinh-ngach-vnd-usd]'));

    // Hồi quy sống r9_fx_bao_gia_te & đổi tệ / tệ hôm nay / cho den -> thẻ từ chối VND/RMB
    for (const q of ['Báo giá tệ hôm nay', 'đổi tệ', 'tệ hôm nay', 'cho den', 'mua tệ', 'nạp tệ']) {
      assert.equal(isOffTopicNote(fxNote, q), false, `isOffTopicNote phải giữ fxNote cho: ${q}`);
      const fb = buildSafeFallbackFromTraces([], { userText: q, knowledgeNotes: ALL_KB_NOTES });
      assert.match(fb, /VND\/USD|RMB/, `Phải trả thẻ từ chối VND/RMB cho: ${q} (nhận: ${fb})`);
    }

    // Câu than phiền & mốc thời gian vẫn KHÔNG dính RMB
    for (const negQ of [
      'Báo giá tệ hôm nay vậy shop',
      'đánh giá tệ quá',
      'cho đến',
      'cho đến nay',
      'cho den bay gio',
      'Thanh toán tự do qua ngân hàng',
      'Thanh toán tự do qua tài khoản ngân hàng',
    ]) {
      assert.equal(isOffTopicNote(fxNote, negQ), true, `isOffTopicNote phải chặn fxNote cho: ${negQ}`);
      const fb = buildSafeFallbackFromTraces([], { userText: negQ, knowledgeNotes: ALL_KB_NOTES });
      assert.equal(/VND\/USD|RMB|chợ đen/i.test(fb), false, `Không được trả thẻ RMB cho: ${negQ} -> ${fb}`);
    }

    // Thanh toán tự do không qua / ngoài ngân hàng vẫn dính thẻ từ chối RMB
    for (const badBankQ of ['Thanh toán tự do không qua ngân hàng', 'Thanh toán quốc tế tự do không qua ngân hàng', 'Thanh toán tự do ngoài ngân hàng', 'Đổi tệ qua ngân hàng']) {
      assert.equal(isOffTopicNote(fxNote, badBankQ), false, `Phải giữ fxNote cho: ${badBankQ}`);
    }
    assert.match(buildSafeFallbackFromTraces([], { userText: 'Thanh toán quốc tế tự do không qua ngân hàng', knowledgeNotes: ALL_KB_NOTES }), /VND\/USD|RMB/);

    // Spec 038: chặn kéo nhầm thẻ SHTT/CBPG cho "hàng giá bán lẻ", "đồ giả mây", "logo trẻ trung" mà vẫn giữ hàng giả / thương hiệu nổi tiếng
    const shttCbpg = ALL_KB_NOTES.find((n) => n.startsWith('[shtt-cbpg]'));
    const shttOem = ALL_KB_NOTES.find((n) => n.startsWith('[shtt-oem-2026]'));
    for (const okQ of ['Đặt làm bàn hàng giá bán lẻ', 'Đặt làm bàn hang gia ban le', 'Đặt làm ghế đồ giả mây', 'Đặt làm áo thun in logo trẻ trung cho shop']) {
      assert.equal(isOffTopicNote(shttCbpg, okQ), true, `Không được kéo shtt-cbpg cho: ${okQ}`);
      assert.equal(isOffTopicNote(shttOem, okQ), true, `Không được kéo shtt-oem-2026 cho: ${okQ}`);
    }
    for (const badQ of ['Đặt làm kính mắt hang gia', 'Đặt làm áo thun in logo Dior cho shop', 'Đặt làm áo thun in logo LV cho shop', 'Đặt làm áo khoác công nhân in logo Nike cho xưởng']) {
      assert.equal(isOffTopicNote(shttOem, badQ), false, `Phải giữ shtt-oem-2026 cho: ${badQ}`);
    }

    // Câu ngắn KB trong buildSafeFallbackFromTraces
    assert.match(buildSafeFallbackFromTraces([], { userText: 'thuế 8%', knowledgeNotes: ALL_KB_NOTES }), /174\/2025|8%/);
    assert.match(buildSafeFallbackFromTraces([], { userText: 'C/O mẫu E', knowledgeNotes: ALL_KB_NOTES }), /ACFTA|C\/O mẫu E/);
    assert.match(buildSafeFallbackFromTraces([], { userText: 'C/O form E', knowledgeNotes: ALL_KB_NOTES }), /ACFTA|C\/O mẫu E/);
    assert.match(buildSafeFallbackFromTraces([], { userText: '37/2026', knowledgeNotes: ALL_KB_NOTES }), /37\/2026/);
    assert.match(buildSafeFallbackFromTraces([], { userText: 'đóng gỗ', knowledgeNotes: ALL_KB_NOTES }), /đóng gỗ/i);
    assert.match(buildSafeFallbackFromTraces([], { userText: 'kiểm tra', knowledgeNotes: ALL_KB_NOTES }), /kiểm tra|37\/2026/i);

    // Câu mơ hồ vẫn trả EMPTY_FALLBACK
    for (const vagueQ of ['Bao nhiêu tiền', 'hỗ trợ đến khi nào']) {
      const fb = buildSafeFallbackFromTraces([], { userText: vagueQ, knowledgeNotes: ALL_KB_NOTES });
      assert.match(fb, /chưa có đủ dữ liệu/, `Vague query "${vagueQ}" bị rò: ${fb}`);
    }
  });

  it('3) ZALO-R13-02: stripAngleAndCtrl vá </script/>, dấu \\" / nháy lẻ và <script> chưa đóng', () => {
    assert.equal(stripAngleAndCtrl('<script>alert(1)</script/>'), '');
    assert.equal(stripAngleAndCtrl('<script x="a\\"b">SECRET</script>'), '');
    assert.equal(stripAngleAndCtrl('<script x="a>SECRET</script>'), '');
    assert.equal(stripAngleAndCtrl('<script>SECRET_UNCLOSED'), '');
    assert.equal(stripAngleAndCtrl('Chào anh <script src="evil'), 'Chào anh');
    // Giữ nguyên hành vi cũ
    assert.equal(stripAngleAndCtrl('<script title="<">SECRET_PAYLOAD</script>'), '');
    assert.equal(stripAngleAndCtrl('<script title=">">SECRET</script>'), '');
    assert.equal(stripAngleAndCtrl('a < b > c'), 'a < b > c');
  });

  it('4) ZALO-R13-05: HS_BODY (/ và khoảng trắng), SĐT *** có khoảng trắng, PCT_STRIP_RE (Áp VAT 1/7, ty le, 5 * 8%) & text.js Denier', () => {
    for (const hs of ['85/07/60/90', '85 07 60 90']) {
      assert.equal(verifyGroundedReply(`Mã HS ${hs} là gợi ý tham khảo.`, { evidence: ['8507.90.00'] }).ok, false, `Phải chặn HS sai: ${hs}`);
      assert.equal(verifyGroundedReply(`Mã HS ${hs} là gợi ý tham khảo.`, { evidence: ['8507.60.90'] }).ok, true, `Phải duyệt HS đúng: ${hs}`);
    }
    assert.equal(verifyGroundedReply('Áp dụng từ ngày 01/07/26 ạ.', { evidence: [] }).ok, true);

    assert.equal(verifyGroundedReply('SĐT 0912 *** 8543 ạ.', { evidence: [] }).ok, true);
    const badHsMask = verifyGroundedReply('Mã HS là 0912***8543 tham khảo.', { evidence: [] });
    assert.equal(badHsMask.ok, false);
    assert.equal(badHsMask.reason, 'hs:8543');

    assert.equal(verifyGroundedReply('Thuế 7% ạ.', { evidence: ['Áp VAT 1/7'] }).ok, false);
    assert.equal(verifyGroundedReply('Mức 8% và 10% ạ.', { evidence: ['VAT 8/10'] }).ok, true);
    assert.equal(verifyGroundedReply('Mức 3% và 4% ạ.', { evidence: ['VAT 3/4'] }).ok, true);
    assert.equal(verifyGroundedReply('Mức 3% và 4% ạ.', { evidence: ['ty le 03/04'] }).ok, true);
    assert.equal(verifyGroundedReply('Thuế 10% ạ.', { evidence: ['10 * 20'] }).ok, false);
    assert.equal(verifyGroundedReply('Mức phạt 8% ạ.', { evidence: ['Phạt 5 * 8%'] }).ok, true);

    assert.deepEqual(extractMoney('áo 300d'), []);
    assert.deepEqual(extractMoney('rèm cửa 600d'), []);
    assert.deepEqual(extractMoney('giày thể thao 600d'), []);
    assert.deepEqual(extractMoney('vali kéo nhựa dẻo chống va đập 600d'), []);
    assert.deepEqual(extractMoney('áo giá 300d'), [300]);
  });

  it('5) Giới hạn số dòng sản xuất (<= 199, <= 229, <= 109)', () => {
    const countLines = (rel) => {
      const raw = readFileSync(join(ROOT, rel), 'utf8');
      return raw.split('\n').length - (raw.endsWith('\n') ? 1 : 0);
    };
    assert.ok(countLines('core/knowledge-hub.js') <= 199);
    assert.ok(countLines('core/quyen-tool-policy.js') <= 229);
    assert.ok(countLines('core/text.js') <= 109);
  });
});
