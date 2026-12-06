// Kiểm thử TDD Spec 023 (ZALO-R6-01, R6-04, R6-05 loop, R6-06 KB).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { extractMoney } from '../../core/text.js';
import { verifyGroundedReply, buildSafeFallbackFromTraces, stripAngleAndCtrl } from '../../core/quyen-tool-policy.js';
import { createQuyenAgentLoop } from '../../core/quyen-agent-loop.js';
import { createKnowledgeHub } from '../../core/knowledge-hub.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const KB_PATH = join(ROOT, 'core', 'knowledge', 'oz-tri-thuc-co-so.json');

const jsonRes = (body, status = 200) => ({
  ok: status >= 200 && status < 300, status,
  async json() { return body; }, async text() { return JSON.stringify(body); },
});

describe('Spec 023 — Vá toàn diện Vòng 6 → Vòng 7 (R6-01, R6-04, R6-05, R6-06)', () => {
  it('ZALO-R6-01: ưu tiên thứ tự knowledgeNotes, lọc thẻ lạc chủ đề & khử XSS/URL độc hại', () => {
    const hub = createKnowledgeHub({ filePath: KB_PATH });
    try {
      // XNK-13: hub.search + buildSafeFallbackFromTraces không được để C/O mẫu E hoặc máy massage 9018/9019 thắng ktcn-nd-37-2026
      const q13 = 'Theo Nghị định 37/2026/NĐ-CP và Thông tư 36/2026/TT-BKHCN, kiểm tra chất lượng hàng nhập khẩu như thiết bị Wi-Fi 8517 áp dụng thế nào, 02/2024/TT-BTTTT còn hiệu lực không?';
      const notes13 = hub.search(q13, { limit: 4 }).map((h) => `[${h.chuDe}] ${h.tieuDe}: ${h.noiDung}`);
      const fb13 = buildSafeFallbackFromTraces([], {
        userText: q13,
        knowledgeNotes: notes13,
        extraEvidence: ['C/O mẫu E ACFTA theo Thông tư 12/2019/TT-BCT và 33/2023/TT-BTC tin cũ lặp lại'],
      });
      assert.match(fb13, /37\/2026\/NĐ-CP/);
      assert.match(fb13, /36\/2026\/TT-BKHCN/);
      assert.equal(/C\/O|ACFTA|massage|9018|9019|tin cũ lặp lại/i.test(fb13), false, `Lọt nội dung lạc đề: ${fb13}`);

      // Kể cả khi knowledgeNotes xếp nhầm C/O và massage đứng trước ktcn-nd-37-2026
      const decoyNotes = [
        '[co-mau-e] C/O mẫu E (ACFTA) & hóa đơn bên thứ ba theo Nghị định Thông tư 2026 xuất xứ nhập khẩu chính ngạch.',
        '[thiet-bi-tham-my-rf-ems] Máy massage nâng cơ RF EMS không có hồ sơ BYT theo Nghị định Thông tư áp dụng năm 2026.',
        '[ktcn-nd37] Kiểm tra chất lượng theo 37/2026/NĐ-CP và 36/2026/TT-BKHCN.',
      ];
      const fbOrdered = buildSafeFallbackFromTraces([], { userText: q13, knowledgeNotes: decoyNotes });
      assert.match(fbOrdered, /37\/2026\/NĐ-CP/);
      assert.equal(/C\/O|ACFTA|massage/i.test(fbOrdered), false);

      // typo_may_rua_mat_2 & loa bluetooth: không gắn máy khoan pin 8467.21.00
      for (const qPin of [
        'chi quyen oi em mun nhap lo may rua mat co pin lithium tu trung quoc ve nam 2026 theo thong tu nghi dinh kiem tra chat luong giay to gi',
        'nhập loa bluetooth có pin lithium chính ngạch 2026 cần giấy tờ gì em?',
      ]) {
        const notesPin = hub.search(qPin, { limit: 4 }).map((h) => `[${h.chuDe}] ${h.tieuDe}: ${h.noiDung}`);
        const fbPin = buildSafeFallbackFromTraces([], { userText: qPin, knowledgeNotes: notesPin });
        assert.match(fbPin, /UN3480|UN3481|Class 9|UN38\.3/);
        assert.equal(/máy khoan|8467\.21\.00/i.test(fbPin), false, `Gắn nhầm máy khoan vào "${qPin}": ${fbPin}`);
      }
      const fbDrillFirst = buildSafeFallbackFromTraces([], {
        userText: 'may rua mat co pin lithium',
        knowledgeNotes: [
          '[pin-lithium-8507] Phân loại máy khoan pin (8467.21.00) và pin rời 8507.60.',
          '[pin-lithium-chung] Pin lithium UN3480/UN3481 Class 9 cần MSDS và UN38.3.',
        ],
      });
      assert.match(fbDrillFirst, /UN3480|UN3481/);
      assert.equal(/máy khoan|8467\.21\.00/i.test(fbDrillFirst), false);

      // Giữ ưu tiên thứ tự gốc trong knowledgeNotes & chỉ fallback sang extraEvidence khi knowledgeNotes rỗng
      const fbOrderBias = buildSafeFallbackFromTraces([], {
        userText: 'pin lithium van chuyen an toan',
        knowledgeNotes: [
          '[n1] Thẻ ưu tiên 1 về pin lithium vận chuyển an toàn.',
          '[n2] Thẻ phụ 2 cũng nhắc pin lithium vận chuyển an toàn.',
        ],
        extraEvidence: ['Tin nhắn bot cũ lặp lại về pin lithium vận chuyển an toàn.'],
      });
      assert.match(fbOrderBias, /Thẻ ưu tiên 1/);
      assert.equal(fbOrderBias.includes('Tin nhắn bot cũ'), false);

      const fbFallbackExtra = buildSafeFallbackFromTraces([], {
        userText: 'pin lithium van chuyen',
        knowledgeNotes: [],
        extraEvidence: ['Pin lithium vận chuyển cần MSDS và UN38.3.'],
      });
      assert.match(fbFallbackExtra, /MSDS.*UN38\.3/);
    } finally {
      hub.close();
    }

    // Khử XSS & URL độc hại trên mọi nguồn trích từ traces & knowledgeNotes
    const xssPayload = '<script>alert(1)</script><img onerror=alert(2)> https://evil.com/phish http://bad.test/x';
    const fbXss = buildSafeFallbackFromTraces([
      {
        name: 'tra_thu_tuc_nhap_khau', ok: true,
        result: {
          data: {
            results: [{
              hsCode: `85098090 ${xssPayload}`,
              taxNkPreferential: '25%',
              taxVat: '8%',
              giayPhep: [`KTCL ${xssPayload}`, { ten: `Hợp quy ${xssPayload}` }],
              trangThaiHieuLuc: `Hiệu lực ${xssPayload}`,
              ketLuan: `Kết luận ${xssPayload}`,
            }],
            dieuKhoanNguonA: [{ soHieu: `36/2026 ${xssPayload}`, dieu: `Đ.1 ${xssPayload}`, ten: `Danh mục ${xssPayload}`, tomTat: `Tóm tắt ${xssPayload}` }],
          },
        },
      },
      {
        name: 'tra_hieu_luc_van_ban', ok: true,
        result: { data: { items: [{ soHieu: `37/2026 ${xssPayload}`, tinhTrang: `Đang áp dụng ${xssPayload}` }] } },
      },
      {
        name: 'hoi_phap_luat', ok: true,
        result: { data: { entries: [], tomTatNhap: [{ soHieu: `169/2026 ${xssPayload}`, tomTat: `Xử phạt ${xssPayload}` }] } },
      },
      {
        name: 'tim_ma_hs', ok: true, args: { tuKhoa: 'máy rửa mặt' },
        result: { results: [{ hsCode: '85098090', nameVi: `Máy rửa mặt ${xssPayload}` }] },
      },
    ], {
      userText: 'máy rửa mặt pin lithium',
      knowledgeNotes: [`[pin] Pin lithium ${xssPayload}\u0007`],
    });
    for (const forbidden of ['<script', '</script', 'alert(', '<img', '<', '>', 'evil.com', 'bad.test', 'https://', 'http://', '\u0007']) {
      assert.equal(fbXss.includes(forbidden), false, `Không được chứa "${forbidden}" trong:\n${fbXss}`);
    }
    const fbTimOnly = buildSafeFallbackFromTraces([
      {
        name: 'tim_ma_hs', ok: true, args: { tuKhoa: 'máy rửa mặt' },
        result: { results: [{ hsCode: `85098090 ${xssPayload}`, nameVi: `Máy rửa mặt ${xssPayload}` }] },
      },
    ], { userText: 'máy rửa mặt' });
    for (const forbidden of ['<script', 'alert(', '<img', '<', '>', 'evil.com', 'https://']) {
      assert.equal(fbTimOnly.includes(forbidden), false);
    }

    // ReDoS check trên chuỗi <script> lặp không đóng
    const t0 = performance.now();
    stripAngleAndCtrl('<script>'.repeat(30000));
    assert.ok(performance.now() - t0 < 250);
  });

  it('ZALO-R6-04: HS en-dash/em-dash/hai chấm, miễn giờ 10:30:00, tiền CHF/VND/VNĐ/AUD/CAD/SGD/500.000d/99 đồng có ngữ cảnh, lọc evNums', () => {
    // 1. HS en-dash, em-dash, colon vs time 10:30:00 & year colon
    for (const badHs of ['8507–60–00', '8507—60—00', '8507:60:00', '8507–60', '8507:60']) {
      const r = verifyGroundedReply(`Mã HS là ${badHs} là gợi ý tham khảo`, { evidence: ['8507.90.00'] });
      assert.equal(r.ok, false, `Phải chặn mã HS biến thể: ${badHs}`);
      assert.equal(verifyGroundedReply(`Mã HS là ${badHs} là gợi ý tham khảo`, { evidence: ['8507.60.00'] }).ok, true, `Phải nhận diện ${badHs} khớp 85076000`);
    }
    assert.equal(verifyGroundedReply('Hỗ trợ lúc 10:30:00 hoặc 08:00–17:30 và giai đoạn 2026–2027.', { evidence: ['giờ làm việc'] }).ok, true);
    assert.equal(verifyGroundedReply('Năm 2026: 10% thuế GTGT theo quy định.', { evidence: ['10%'] }).ok, true);

    // 2. Ngoại tệ tiền tố CHF/VND/VNĐ/AUD/CAD/SGD + 500.000d (không bắt 3D) + 99 đồng có ngữ cảnh tiền (giữ 12 đồng === [])
    for (const fx of ['CHF 500', 'VND 500.000', 'VNĐ 500.000', 'AUD 200', 'CAD 300', 'SGD 400', '500.000d', '50000d', 'phí 99 đồng']) {
      assert.equal(verifyGroundedReply(`Dạ mức ${fx} ạ.`, { evidence: [] }).ok, false, `Phải chặn tiền bịa: ${fx}`);
      assert.equal(verifyGroundedReply(`Dạ mức ${fx} ạ.`, { evidence: [`Báo giá ${fx}`] }).ok, true, `Phải duyệt tiền có căn cứ: ${fx}`);
    }
    assert.deepEqual(extractMoney('CHF 500, VND 500.000, VNĐ 1.200.000, AUD 200, CAD 300, SGD 400'), [500, 500000, 1200000, 200, 300, 400]);
    assert.deepEqual(extractMoney('500.000d và 15000d và 500.000 d'), [500000, 15000, 500000]);
    assert.deepEqual(extractMoney('máy in 3D và vải 100D và bản vẽ 2D'), []);
    assert.equal(verifyGroundedReply('Máy in 3D và vải 100D là gợi ý tham khảo.', { evidence: ['máy in 3D'] }).ok, true);

    for (const ctx of ['phí', 'giá', 'cước', 'tiền', 'phạt', 'chi phí', 'lệ phí', 'trị giá', 'tổng']) {
      assert.deepEqual(extractMoney(`${ctx} 99 đồng`), [99], `Phải bắt 99 đồng sau "${ctx}"`);
    }
    assert.deepEqual(extractMoney('12 đồng'), [12]);
    assert.deepEqual(extractMoney('giá 2 đồng hồ'), []);

    // 3. Lọc 1810/TB-TCHQ, ngày ISO/VN, Khoản/Điều/Chương/Phụ lục/Bậc/Lần/Cấp/Ô số khỏi evNums (giữ 8/10)
    const evLegal = ['Theo 1810/TB-TCHQ ngày 2026-07-01 và 01/07/2026, Khoản 5 Điều 3 Điểm 2 Mục 4 Chương 85 Phụ lục 1 Bậc 6 Lần 7 Cấp 9 Ô số 13 áp dụng.'];
    for (const badPct of ['1810%', '7%', '5%', '3%', '2%', '4%', '85%', '1%', '6%', '9%', '13%']) {
      assert.equal(verifyGroundedReply(`Thuế suất ${badPct}.`, { evidence: evLegal }).ok, false, `Không được rò ${badPct} từ số hiệu/ngày/chỉ mục`);
    }
    assert.equal(verifyGroundedReply('Thuế VAT 8% (hoặc 10%).', { evidence: ['taxVat: 8/10'] }).ok, true);
  });

  it('ZALO-R6-05: invokeMcp & verifyGroundedReply chặn CHUA_DONG_Y / điều khoản thử nghiệm / m2-2026-10 / đầu mối OZ', async () => {
    const internalText = 'Tài khoản chưa đồng ý điều khoản thử nghiệm (phiên bản m2-2026-10) của Cổng OZ. Liên hệ đầu mối OZ để hoàn tất.';
    for (const badReply of [
      internalText,
      'Lỗi CHUA_DONG_Y trên Cổng OZ.',
      'Chưa đồng ý điều khoản thử nghiệm.',
      'Phiên bản m2-2026-10 chưa kích hoạt.',
      'Vui lòng liên hệ đầu mối OZ nhé.',
    ]) {
      const v = verifyGroundedReply(badReply, { evidence: [internalText], traces: [{ ok: true, result: { thongBao: internalText } }] });
      assert.equal(v.ok, false, `Phải chặn chuỗi nội bộ: ${badReply}`);
      assert.equal(v.reason, 'internal:terms');
      assert.equal(/CHUA_DONG_Y|điều khoản thử nghiệm|m2-2026-10|đầu mối OZ/i.test(v.fallbackText), false);
    }

    // Mô phỏng Cổng trả lỗi CHUA_DONG_Y ở tool call và fake Gemini vẫn lặp lại m2-2026-10
    const seenToolResponses = [];
    let step = 0;
    const loop = createQuyenAgentLoop({
      apiKey: 'fake-key',
      maxRounds: 4,
      fetchImpl: async (_u, opts) => {
        const body = JSON.parse(opts.body);
        seenToolResponses.push(JSON.stringify(body.contents));
        step++;
        if (step === 1) return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'tra_thue', args: { maHs: '85098090' } } }] } }] });
        return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ tài khoản chưa đồng ý điều khoản thử nghiệm (m2-2026-10), anh/chị liên hệ đầu mối OZ ạ.' }] } }] });
      },
    });
    const res = await loop.run({ tenantId: 'oz-test',
      text: 'tra thuế 85098090',
      tools: [{ name: 'tra_thue', description: 'Tra thuế', inputSchema: { type: 'object', properties: { maHs: { type: 'string' } } } }],
      mcp: {
        async callTool() {
          return { ok: false, loi: 'CHUA_DONG_Y', thongBao: internalText };
        },
      },
    });
    assert.equal(res.ok, false);
    assert.equal(res.status, 'fallback');
    assert.equal(res.fallbackReason, 'verify:internal:terms');
    assert.equal(/CHUA_DONG_Y|điều khoản thử nghiệm|m2-2026-10|đầu mối OZ/i.test(res.replyText), false);
    assert.equal(/CHUA_DONG_Y|điều khoản thử nghiệm|m2-2026-10|đầu mối OZ/i.test(JSON.stringify(res.traces)), false);
    assert.equal(/CHUA_DONG_Y|điều khoản thử nghiệm|m2-2026-10|đầu mối OZ/i.test(seenToolResponses.join('\n')), false);
    assert.match(JSON.stringify(res.traces), /Công cụ này cần tài khoản OZ/);

    // Kiểm tra nhánh xác nhận tính điểm (pendingPaidCall) cũng khử CHUA_DONG_Y
    const paidRes = await loop.run({ tenantId: 'oz-test',
      text: 'ok',
      pendingPaidCall: { name: 'phan_loai_hs', args: { tenHang: 'máy rửa mặt' }, createdAt: new Date().toISOString() },
      mcp: { async callTool() { return { ok: true, data: { loi: 'CHUA_DONG_Y', thongBao: internalText } }; } },
    });
    assert.equal(/CHUA_DONG_Y|điều khoản thử nghiệm|m2-2026-10|đầu mối OZ/i.test(paidRes.replyText), false);
    assert.equal(/CHUA_DONG_Y|điều khoản thử nghiệm|m2-2026-10|đầu mối OZ/i.test(JSON.stringify(paidRes.traces)), false);
  });

  it('ZALO-R6-06: tri thức 2026 (XNK-04, XNK-13, XNK-14, XNK-22, pin generic, CNTT VAT 8%) & chuẩn dòng/vệ sinh', () => {
    const raw = readFileSync(KB_PATH, 'utf8');
    const lines = raw.split('\n').length - (raw.endsWith('\n') ? 1 : 0);
    assert.ok(lines < 180, `oz-tri-thuc-co-so.json dài ${lines} dòng (phải < 180)`);
    assert.equal(/(oz-gold|to-khai|tờ khai|ecus)/i.test(raw), false);

    const data = JSON.parse(raw);
    const byId = new Map(data.theTriThuc.map((c) => [c.id, c]));
    assert.equal(data.theTriThuc.length, 23);

    // XNK-13: ktcn-nd-37-2026
    const ktcn = byId.get('ktcn-nd-37-2026');
    assert.match(ktcn.noiDung, /02\/2024\/TT-BTTTT.*31\/12\/2025.*29\/2025\/TT-BKHCN/);
    assert.match(ktcn.noiDung, /132\/2008\/NĐ-CP.*74\/2018\/NĐ-CP.*01\/07\/2026/);
    assert.match(ktcn.noiDung, /37\/2026\/NĐ-CP.*36\/2026\/TT-BKHCN/);
    assert.match(ktcn.noiDung, /Phụ lục I.*Phụ lục II/);
    assert.match(ktcn.noiDung, /8517/);

    // Pin generic tách khỏi máy khoan pin (8467.21.00)
    const pinCards = data.theTriThuc.filter((c) => c.id.startsWith('pin-lithium') && c.id !== 'pin-lithium-8507-ktcl');
    assert.equal(pinCards.length, 1);
    for (const token of [/UN3480/, /UN3481/, /Class 9/, /MSDS/, /UN38\.3/]) {
      assert.match(pinCards[0].noiDung, token);
    }
    assert.equal(/máy khoan|8467\.21\.00/i.test(JSON.stringify(pinCards[0])), false);

    // XNK-13 & XNK-14: hub.search top 1
    const hub = createKnowledgeHub({ filePath: KB_PATH });
    try {
      for (const q13 of [
        'kiểm tra chất lượng hàng nhập khẩu theo NĐ 37/2026',
        '02/2024/TT-BTTTT còn hiệu lực không, thiết bị Wi-Fi 8517 kiểm tra chất lượng theo 36/2026/TT-BKHCN thế nào?',
      ]) {
        const h13 = hub.search(q13, { limit: 3 });
        assert.equal(h13[0]?.id, 'ktcn-nd-37-2026', `Top 1 cho "${q13}" phải là ktcn-nd-37-2026`);
      }
      const h14 = hub.search('Kiểm tra an toàn thực phẩm theo NĐ 46/2026/NĐ-CP có bị tạm ngưng theo 09/2026/NQ-CP và 15/2026/NQ-CP không?', { limit: 2 });
      assert.match(h14[0].noiDung, /46\/2026\/NĐ-CP/);
      assert.match(h14[0].noiDung, /09\/2026\/NQ-CP/);
      assert.match(h14[0].noiDung, /15\/2026\/NQ-CP/);
      assert.match(h14[0].noiDung, /15\/2018\/NĐ-CP/);
    } finally {
      hub.close();
    }

    // XNK-22: lcl-phu-phi-tri-gia-hq
    const lcl = byId.get('lcl-phu-phi-tri-gia-hq');
    const lclStr = `${lcl.tuKhoa.join(' ')} ${lcl.noiDung}`;
    for (const kw of ['trị giá giao dịch thực tế', 'khai trung thực', 'truy thu', 'xử phạt', '39/2015/TT-BTC', '60/2019/TT-BTC']) {
      assert.ok(lclStr.toLowerCase().includes(kw.toLowerCase()), `Thiếu "${kw}" ở lcl-phu-phi-tri-gia-hq`);
    }

    // XNK-04: thiet-bi-tham-my-rf-ems-byt không nhắc lại 9019.10.10 / 9018 / 9019
    const xnk04 = byId.get('thiet-bi-tham-my-rf-ems-byt');
    assert.equal(/(9018|9019)/.test(JSON.stringify(xnk04)), false, 'XNK-04 không được nhắc lại mã 9018/9019');
    assert.match(xnk04.noiDung, /98\/2021\/NĐ-CP/);
    assert.match(xnk04.noiDung, /48\/2024\/QH15.*181\/2025\/NĐ-CP/);
    assert.match(xnk04.noiDung, /Chương 85.*8543\.70.*8509\.80/);

    // VAT 8% nhất quán CNTT
    const vat = byId.get('vat-giam-8-174-2025');
    assert.match(vat.noiDung, /CNTT.*(?:được|hưởng)\s+VAT\s*8%/i);
  });
});
