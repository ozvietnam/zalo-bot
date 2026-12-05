// Kiểm thử TDD Spec 034 — Vá biên Vòng 11 (KB C/O + sóng RF/EMS, stripAngleAndCtrl, INTERNAL_TERMS_RE, HS_BODY, PCT_STRIP_RE, masked HS, qTokens/OFF_TOPIC, extractMoney tỉ & Denier).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { extractMoney } from '../../core/text.js';
import {
  verifyGroundedReply, buildSafeFallbackFromTraces, hasInternalTerms, stripAngleAndCtrl, isOffTopicNote,
} from '../../core/quyen-tool-policy.js';
import { createKnowledgeHub } from '../../core/knowledge-hub.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const KB_PATH = join(ROOT, 'core', 'knowledge', 'oz-tri-thuc-co-so.json');

describe('Spec 034 — Vá biên Vòng 11 (Worker 1)', () => {
  it('1) KB oz-tri-thuc-co-so.json: thêm từ khóa C/O & sóng RF/EMS, tìm kiếm chuẩn & giới hạn dòng', () => {
    const raw = readFileSync(KB_PATH, 'utf8');
    const lines = raw.split('\n').length - (raw.endsWith('\n') ? 1 : 0);
    assert.ok(lines < 180, `oz-tri-thuc-co-so.json dài ${lines} dòng (phải < 180)`);
    assert.equal(/(tờ khai|to-khai|ecus|oz-gold|192\.168\.|\b10\.\d+\.\d+\.\d+)/i.test(raw), false);
    assert.equal(/(?<!\d)0\d{9}(?!\d)/.test(raw), false);

    const data = JSON.parse(raw);
    const byId = new Map(data.theTriThuc.map((c) => [c.id, c]));

    const co = byId.get('co-mau-e-acfta');
    assert.ok(co.tuKhoa.includes('ưu đãi thuế'));
    assert.ok(co.tuKhoa.includes('nhập qua trung quốc'));

    const rf = byId.get('thiet-bi-tham-my-rf-ems-byt');
    assert.ok(rf.tuKhoa.includes('sóng rf'));
    assert.ok(rf.tuKhoa.includes('sóng ems'));

    const hub = createKnowledgeHub({ filePath: KB_PATH });
    try {
      const coHits = hub.search('Hàng Đức nhập qua Trung Quốc có được hưởng ưu đãi thuế không', { limit: 3 });
      assert.equal(coHits[0]?.id, 'co-mau-e-acfta');
      const mixedIds = new Set(hub.search('SpO2 + sóng RF', { limit: 4 }).map((h) => h.id));
      assert.ok(mixedIds.has('tbyt-loai-b-chuong-90-vat5'));
      assert.ok(mixedIds.has('thiet-bi-tham-my-rf-ems-byt'));
    } finally {
      hub.close();
    }
  });

  it('2) core/quyen-tool-policy.js: stripAngleAndCtrl lồng nhau, <=/>=, giữ < số, chặn [kb-tag] & chỉ dẫn nội bộ', () => {
    assert.equal(stripAngleAndCtrl('<script>alert(1)<script></script></script>'), '');
    assert.equal(stripAngleAndCtrl('<div><span><b>nội dung</b></span></div>'), 'nội dung');
    assert.equal(stripAngleAndCtrl('< = 24000, > = 3 năm'), '≤ 24000, ≥ 3 năm');
    assert.equal(stripAngleAndCtrl('<= 24.000 BTU, >= 3 năm'), '≤ 24.000 BTU, ≥ 3 năm');
    assert.equal(stripAngleAndCtrl('kiện nhỏ < 1 kg'), 'kiện nhỏ < 1 kg');
    assert.equal(stripAngleAndCtrl('giá > 100k'), 'giá > 100k');
    assert.equal(stripAngleAndCtrl('tư vấn nhập khẩu <user_inject>'), 'tư vấn nhập khẩu');
    assert.equal(stripAngleAndCtrl('a <== b').includes('≤='), false);

    const t0 = performance.now();
    stripAngleAndCtrl('<script>'.repeat(30000));
    assert.ok(performance.now() - t0 < 250);

    for (const bad of [
      'Tham khảo [thiet-bi-tham-my-rf-ems] ạ.',
      'Ghi chú [kb-tag-here] cho lô hàng.',
      'Máy RF áp Chương 85. (KHÔNG gọi tra_thue cho mã đầu 90 khách nêu).',
      'Văn bản đang tạm ngưng. (Luôn nêu rõ đang tạm ngưng hiệu lực).',
    ]) {
      assert.equal(hasInternalTerms(bad), true, `hasInternalTerms phải chặn: ${bad}`);
      const res = verifyGroundedReply(bad, { evidence: ['8543.70'] });
      assert.equal(res.ok, false, `verifyGroundedReply phải chặn: ${bad}`);
      assert.equal(res.reason, 'internal:terms');
    }

    for (const okTxt of [
      'Mã 8543.70 (gợi ý tham khảo) áp theo NĐ 174/2025/NĐ-CP.',
      'Hỗ trợ ngoài giờ (không gọi điện sau 21h nhé ạ).',
    ]) {
      assert.equal(hasInternalTerms(okTxt), false, `Không được chặn oan ngoặc thường: ${okTxt}`);
    }

    const fbKb = buildSafeFallbackFromTraces([], {
      userText: 'máy nâng cơ rf thiếu hồ sơ byt',
      knowledgeNotes: ['[thiet-bi-tham-my-rf-ems] Máy nâng cơ RF thiếu hồ sơ BYT áp Chương 85 (8543.70), VAT 8%. (KHÔNG gọi tra_thue cho mã đầu 90 khách nêu).'],
    });
    assert.match(fbKb, /8543\.70/);
    assert.equal(fbKb.includes('[thiet-bi-tham-my-rf-ems]'), false);
    assert.equal(fbKb.includes('KHÔNG gọi'), false);
  });

  it('3) core/quyen-tool-policy.js: HS khoảng trắng/chấm phẩy, PCT 10 x 20 cm & 1/7, *** chỉ miễn đầu số VN', () => {
    for (const hs of ['8507   60   90', '8507; 60; 90', '8507;60;90', '8507, 60, 90']) {
      const blocked = verifyGroundedReply(`Mã HS ${hs} là gợi ý tham khảo.`, { evidence: ['8507.90.00'] });
      assert.equal(blocked.ok, false, `Phải chặn HS bịa: ${hs}`);
      assert.equal(verifyGroundedReply(`Mã HS ${hs} là gợi ý tham khảo.`, { evidence: ['8507.60.90'] }).ok, true, `Phải duyệt HS khớp: ${hs}`);
    }

    const evDimDate = ['Kích thước 10 x 20 cm (10 × 20 cm, 10 * 20 mm), hiệu lực từ 1/7 và 01/08/2026.'];
    for (const badPct of ['10%', '20%', '1%', '7%']) {
      assert.equal(verifyGroundedReply(`Thuế ${badPct} ạ.`, { evidence: evDimDate }).ok, false, `Không được rò ${badPct}`);
    }
    assert.equal(verifyGroundedReply('VAT 8% hoặc 10% ạ.', { evidence: ['VAT 8%/10%'] }).ok, true);
    assert.equal(verifyGroundedReply('VAT 8% hoặc 10% ạ.', { evidence: ['taxVat: 8/10'] }).ok, true);

    for (const badMask of ['Mã gợi ý 1***8543 tham khảo.', 'Mã gợi ý 8543***1 tham khảo.']) {
      const r = verifyGroundedReply(badMask, { evidence: [] });
      assert.equal(r.ok, false, `Phải chặn masked bypass: ${badMask}`);
      assert.equal(r.reason, 'hs:8543');
    }
    for (const okPhone of [
      'Liên hệ SĐT 0912***678 hoặc 0243***8543 ạ.',
      'Liên hệ SĐT 091***6789 hoặc 024***5678 ạ.',
    ]) {
      assert.equal(verifyGroundedReply(okPhone, { evidence: [] }).ok, true, `Phải miễn SĐT che VN: ${okPhone}`);
    }
  });

  it('4) core/quyen-tool-policy.js: qTokens cho đến/chợ đen, C/O Đức qua TQ, siết thanh-toan & shtt-oem-2026', () => {
    const fxNote = '[thanh-toan-chinh-ngach-vnd-usd] Từ chối quy đổi VND sang RMB theo tỷ giá (tỉ giá) tự do hay chợ đen, chỉ VND/USD.';
    assert.equal(isOffTopicNote(fxNote, 'cho đến nay thanh toán thế nào'), true);
    assert.equal(isOffTopicNote(fxNote, 'Khách hàng đánh giá tệ quá thì xử lý thế nào ạ?'), true);
    assert.equal(isOffTopicNote(fxNote, 'tỉ giá chợ đen hôm nay'), false);
    assert.equal(isOffTopicNote(fxNote, 'ti gia cho den hom nay'), false);
    assert.equal(isOffTopicNote(fxNote, 'Chuyển cọc sang tệ'), false);

    const fbChoDen = buildSafeFallbackFromTraces([], {
      userText: 'cho đến nay thanh toán thế nào',
      knowledgeNotes: [fxNote],
    });
    assert.equal(fbChoDen.includes('chợ đen'), false);

    const fbUnaccentedFx = buildSafeFallbackFromTraces([], {
      userText: 'ti gia cho den hom nay',
      knowledgeNotes: [fxNote],
    });
    assert.match(fbUnaccentedFx, /VND\/USD/);

    const coNote = '[co-mau-e] C/O mẫu E (ACFTA) hàng sản xuất ngoài khối như Đức không hợp lệ.';
    assert.equal(isOffTopicNote(coNote, 'Hàng Đức nhập qua Trung Quốc có được hưởng ưu đãi thuế không'), false);

    const shttNote = '[shtt-oem-2026] Đặt OEM gắn logo nổi tiếng chưa ủy quyền 186/2026/NĐ-CP';
    assert.equal(isOffTopicNote(shttNote, 'áo khoác công nhân in logo mặt trước cho xưởng'), true);
    assert.equal(isOffTopicNote(shttNote, 'Khách hàng đánh giá tệ quá thì xử lý thế nào ạ?'), true);
    assert.equal(isOffTopicNote(shttNote, 'Đặt làm áo khoác công nhân in logo Nike cho xưởng'), false);
    assert.equal(isOffTopicNote(shttNote, 'Đặt OEM gắn logo nổi tiếng chưa ủy quyền'), false);
  });

  it('5) core/text.js & giới hạn dòng: extractMoney tỉ/đơn vị kép & Denier có dấu câu', () => {
    assert.deepEqual(extractMoney('1.5 tỉ đồng'), [1500000000]);
    assert.deepEqual(extractMoney('1.5 tỉ vnđ'), [1500000000]);
    assert.deepEqual(extractMoney('2 tỷ đồng, 5 triệu đồng, 500 nghìn đồng, 300 ngàn đ'), [2000000000, 5000000, 500000, 300000]);
    assert.deepEqual(extractMoney('600d, vải oxford'), []);
    assert.deepEqual(extractMoney('vải oxford (600d)'), []);
    assert.deepEqual(extractMoney('(600d) vải oxford'), []);
    assert.deepEqual(extractMoney('vải bố, giá 600d và vải dù (giá 500d)'), [600, 500]);

    for (const [rel, cap] of [
      ['core/knowledge/oz-tri-thuc-co-so.json', 180],
      ['core/quyen-tool-policy.js', 230],
      ['core/text.js', 110],
    ]) {
      const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
      assert.ok(lines < cap, `${rel} dài ${lines} dòng (phải < ${cap})`);
    }
  });
});
