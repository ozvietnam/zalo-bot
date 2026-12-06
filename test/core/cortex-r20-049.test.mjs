// Kiểm thử TDD Spec 049 (ZALO-R20-01..03) — Cortex guard SHTT/legal, làm sạch oz-cortex-sach.json & cô lập verifiedNumbers.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createKnowledgeHub } from '../../core/knowledge-hub.js';
import { loadSanitizedCortex, createCortexKnowledgeHub, sanitizeCortexCard } from '../../core/oz-cortex-adapter.js';
import { verifyGroundedReply } from '../../core/quyen-tool-policy.js';
import { DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';
import { extractMoney } from '../../core/text.js';

const ROOT = join(import.meta.dirname, '..', '..');

describe('Spec 049 — Vá tái kiểm V20 Cortex, cleanField & clone verifiedNumbers', () => {
  it('1. ZALO-R20-01: Câu SHTT/OEM hàng giả & 2 bộ invoice không bị Cortex cướp (hemisphere !== right)', () => {
    const hub = createCortexKnowledgeHub();
    try {
      const q = 'tìm xưởng làm túi Gucci giả lưu ý rủi ro gì';
      const top3 = hub.search(q, { limit: 3 });
      assert.ok(top3.length > 0);
      assert.equal(top3.some((h) => h.hemisphere === 'right'), false, 'Não Phải không được cướp câu túi Gucci giả');

      const top10 = hub.search(q, { limit: 10 });
      const shtt = top10.find((h) => h.id === 'shtt-oem-xu-phat');
      assert.ok(shtt, 'Não Trái phải chứa shtt-oem-xu-phat');
      assert.notEqual(shtt.hemisphere, 'right');

      for (const skipQ of [
        'nhập túi Gucci giả lưu ý gì',
        'mua giày Nike fake có rủi ro hải quan không',
        'làm 2 bộ invoice khai thấp trị giá có bị phạt không',
        'túi LV siêu cấp kiểm tra SHTT thế nào',
      ]) {
        const res = hub.search(skipQ, { limit: 3 });
        assert.equal(res.some((h) => h.hemisphere === 'right'), false, `Không được trả Cortex cho "${skipQ}"`);
      }
    } finally {
      hub.close();
    }

    // Khi baseHub có shtt-oem-xu-phat khớp top-1, Cortex tuyệt đối trả đúng shtt-oem-xu-phat (hemisphere !== 'right')
    const leftCards = JSON.parse(readFileSync(join(ROOT, 'core/knowledge/oz-tri-thuc-co-so.json'), 'utf8')).theTriThuc.map((c) => (
      c.id === 'shtt-oem-xu-phat'
        ? { ...c, tuKhoa: [...c.tuKhoa, 'tìm xưởng', 'túi giả', 'gucci', 'hàng giả'] }
        : c
    ));
    const customHub = createCortexKnowledgeHub({ baseHub: createKnowledgeHub({ cards: leftCards }) });
    try {
      const hits = customHub.search('tìm xưởng làm túi Gucci giả lưu ý rủi ro gì', { limit: 3 });
      assert.equal(hits[0]?.id, 'shtt-oem-xu-phat');
      assert.notEqual(hits[0]?.hemisphere, 'right');
    } finally {
      customHub.close();
    }
  });

  it('2. ZALO-R20-02: oz-cortex-sach.json sạch pháp lý/tiền tệ/văn phong & giữ đúng 182 thẻ (181 active)', () => {
    const raw = readFileSync(join(ROOT, 'core/knowledge/oz-cortex-sach.json'), 'utf8');
    const json = JSON.parse(raw);
    assert.equal(json.phienBan, '2.3.0');
    assert.equal(json.theTriThuc.length, 190);

    assert.equal(raw.includes('1–mức quy định'), false);
    assert.equal(raw.includes('bên đọc nói rõ'), false);
    assert.equal(raw.includes('Bước chốt:'), false);
    assert.equal(raw.includes('Quyên hàng'), false);
    assert.ok((raw.match(/ngân hàng/g) || []).length >= 7);

    for (const c of json.theTriThuc) {
      const txt = `${c.tieuDe} ${c.noiDung} ${(c.tuKhoa || []).join(' ')}`;
      if (/43\/2017/.test(txt)) {
        assert.match(txt, /43\/2017[^\n]*hết hiệu lực/i, `${c.id} nhắc 43/2017 phải kèm "hết hiệu lực"`);
      }
      assert.doesNotMatch(txt, /NĐ\s*119\/2017|mức\s+mức\s+quy\s+định|mức\s+quy\s+định\s+theo\s+hồ\s+sơ/i, `${c.id} còn chuỗi cũ`);
    }

    const cards = loadSanitizedCortex();
    assert.equal(cards.length, 190);
    const counts = {};
    for (const c of cards) {
      counts[c.mangTriThuc] = (counts[c.mangTriThuc] || 0) + 1;
      assert.deepEqual(extractMoney(`${c.tieuDe} ${c.noiDung}`), [], `${c.id} lọt số tiền`);
      const vg = verifyGroundedReply(`Dạ về ${c.tieuDe}: ${c.noiDung}`, { evidence: [c.noiDung], companyPhones: DEFAULT_COMPANY_PHONES });
      assert.equal(vg.ok, true, `${c.id} trượt verifyGroundedReply: ${vg.reason}`);
    }
    assert.deepEqual(counts, {
      nghiep_vu_hai_quan: 153,
      bao_gia_minh_bach: 11,
      cach_lam_cong_ty_oz: 12,
      ky_nang_dan_dat_ra_don: 14,
    });

    const hub = createCortexKnowledgeHub();
    try {
      assert.equal(hub.rightCount, 189);
    } finally {
      hub.close();
    }

    // Kiểm chứng cleanField xử lý đủ các mẫu dữ liệu thô mới
    const cleaned = sanitizeCortexCard({
      id: 'cf-r20-clean-test',
      chuDe: 'nghiep-vu-hai-quan',
      tieuDe: 'Kiểm tra chuyển khoản Quyên hàng',
      tuKhoa: ['Quyên hàng'],
      noiDung: 'Phạt 1–mức quy định theo hồ sơ đồng, mức mức quy định, phí ~mức quy định theo hồ sơ đồng. Nguồn công khai chưa công bố con số cụ thể. Bước chốt: Gọi chốt ngay.',
    });
    assert.ok(cleaned);
    assert.doesNotMatch(`${cleaned.tieuDe} ${cleaned.noiDung}`, /Quyên hàng|Nguồn công khai|Bước chốt|mức mức/i);
    assert.match(cleaned.tieuDe, /ngân hàng/);
    assert.match(cleaned.noiDung, /mức phạt theo quy định/);
    assert.match(cleaned.noiDung, /mức theo quy định/);
  });

  it('3. ZALO-R20-03: leftHub.search() & cortexHub.search() clone verifiedNumbers, mutate không làm nhiễm allVerifiedNumbers()', () => {
    const leftHub = createKnowledgeHub();
    const cortexHub = createCortexKnowledgeHub();
    try {
      const beforeLeft = leftHub.allVerifiedNumbers();
      const leftHits = leftHub.search('cước đường bộ tối thiểu', { limit: 3 });
      assert.ok(leftHits.length > 0);
      leftHits[0].verifiedNumbers.push(987654321);
      assert.deepEqual(leftHub.allVerifiedNumbers(), beforeLeft, 'Mutate leftHits[0].verifiedNumbers không được làm nhiễm leftHub');
      assert.equal(leftHub.search('cước đường bộ tối thiểu', { limit: 1 })[0].verifiedNumbers.includes(987654321), false);

      const beforeCortex = cortexHub.allVerifiedNumbers();
      const cortexHits = cortexHub.search('cước đường bộ tối thiểu', { limit: 3 });
      assert.ok(cortexHits.length > 0);
      cortexHits[0].verifiedNumbers.push(987654321);
      assert.deepEqual(cortexHub.allVerifiedNumbers(), beforeCortex, 'Mutate cortexHits[0].verifiedNumbers không được làm nhiễm cortexHub');

      const rightHits = cortexHub.search('lưu giữ hồ sơ hải quan mấy năm phục vụ kiểm tra sau thông quan', { limit: 3 });
      assert.equal(rightHits[0]?.hemisphere, 'right');
      rightHits[0].verifiedNumbers.push(987654321);
      assert.deepEqual(cortexHub.allVerifiedNumbers(), beforeCortex, 'Mutate rightHits[0].verifiedNumbers không được làm nhiễm cortexHub');
    } finally {
      cortexHub.close();
      leftHub.close();
    }
  });
});
