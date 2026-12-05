// Kiểm thử TDD Spec 033 — Vá toàn diện Vòng 10 (KB XNK-12/1688/VAT/tỉ giá, text normVi/Denier/đồng, policy HS/PCT/XSS/URL/Markdown/off-topic).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { normVi, extractMoney } from '../../core/text.js';
import {
  verifyGroundedReply, buildSafeFallbackFromTraces, hasInternalTerms, stripAngleAndCtrl, isOffTopicNote,
} from '../../core/quyen-tool-policy.js';
import { createKnowledgeHub } from '../../core/knowledge-hub.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const KB_PATH = join(ROOT, 'core', 'knowledge', 'oz-tri-thuc-co-so.json');

describe('Spec 033 — Vá toàn diện Vòng 10', () => {
  it('1) KB oz-tri-thuc-co-so.json: XNK-12 (Đức/ngoài ACFTA/kho ngoại quan/3 bên) giữ XNK-10/11, ≥/≤, VAT, tỉ giá & giới hạn dòng', () => {
    const raw = readFileSync(KB_PATH, 'utf8');
    const lines = raw.split('\n').length - (raw.endsWith('\n') ? 1 : 0);
    assert.ok(lines < 180, `oz-tri-thuc-co-so.json dài ${lines} dòng (phải < 180)`);
    assert.equal(/(tờ khai|to-khai|ecus|oz-gold|192\.168\.|\b10\.\d+\.\d+\.\d+)/i.test(raw), false);
    assert.equal(/(?<!\d)0\d{9}(?!\d)/.test(raw), false);

    const data = JSON.parse(raw);
    const byId = new Map(data.theTriThuc.map((c) => [c.id, c]));

    const co = byId.get('co-mau-e-acfta');
    assert.ok(co.noiDung.length <= 900, `co-mau-e-acfta.noiDung dài ${co.noiDung.length} (> 900)`);
    for (const kw of ['đức', 'ngoài acfta', 'kho ngoại quan', '3 bên', 'mua bán 3 bên', 'quy tắc xuất xứ']) {
      assert.ok(co.tuKhoa.includes(kw), `Thiếu từ khóa "${kw}" trong co-mau-e-acfta`);
    }
    for (const tok of [
      'Đức', 'kho ngoại quan Hong Kong', '3 bên', 'KHÔNG hợp lệ',
      'không đáp ứng quy tắc xuất xứ Nước thành viên ACFTA', 'không được cấp C/O mẫu E hưởng ưu đãi 0%',
      '12/2019/TT-BCT', '33/2023/TT-BTC', '124/2026/TT-BTC', 'Third Party Invoicing',
      'Ô số 13', 'Ô số 7', 'Ô số 10', 'không mặc nhiên chấp nhận',
    ]) {
      assert.ok(co.noiDung.includes(tok), `Thiếu "${tok}" trong co-mau-e-acfta.noiDung`);
    }
    const fbCo = buildSafeFallbackFromTraces([], {
      userText: 'Hàng sản xuất tại Đức qua kho ngoại quan Hong Kong bán 3 bên xin C/O mẫu E 0%',
      knowledgeNotes: [`[${co.chuDe}] ${co.tieuDe}: ${co.noiDung}`],
    });
    assert.equal(fbCo.includes('…'), false, `co-mau-e-acfta bị cắt cụt:\n${fbCo}`);
    assert.match(fbCo, /cấp lại C\/O\)\./);

    const xuong = byId.get('loc-xuong-1688');
    assert.match(xuong.noiDung, /≥ 3 năm/);
    assert.match(xuong.noiDung, /≥ 20%/);
    assert.equal(xuong.noiDung.includes('>='), false);

    const vat = byId.get('vat-giam-8-174-2025');
    assert.match(vat.noiDung, /≤ 24\.000 BTU/);
    assert.equal(vat.noiDung.includes('<='), false);
    for (const kw of ['áp dụng', 'thuế vat 8%', 'mặt hàng được giảm']) {
      assert.ok(vat.tuKhoa.includes(kw), `Thiếu "${kw}" trong vat-giam-8-174-2025`);
    }

    const fx = byId.get('thanh-toan-chinh-ngach-khong-doi-rmb');
    for (const kw of ['tỉ giá', 'tỷ giá', 'tỉ giá chợ đen', 'tỷ giá chợ đen', 'quy đổi ngoại tệ']) {
      assert.ok(fx.tuKhoa.includes(kw), `Thiếu "${kw}" trong thanh-toan-chinh-ngach-khong-doi-rmb`);
    }
    assert.ok(fx.noiDung.includes('theo tỷ giá (tỉ giá) tự do hay chợ đen'));

    const hub = createKnowledgeHub({ filePath: KB_PATH });
    try {
      assert.equal(hub.search('hàng xuất xứ Đức chuyển qua kho ngoại quan Hong Kong mua bán 3 bên xin C/O mẫu E', { limit: 3 })[0]?.id, 'co-mau-e-acfta');
      assert.equal(hub.search('C/O form E hóa đơn bên thứ ba Hong Kong quên tích Ô số 13', { limit: 3 })[0]?.id, 'co-mau-e-acfta');
      assert.equal(hub.search('tỉ giá chợ đen quy đổi ngoại tệ hôm nay', { limit: 3 })[0]?.id, 'thanh-toan-chinh-ngach-khong-doi-rmb');
    } finally {
      hub.close();
    }
  });

  it('2) core/text.js: normVi bỏ zero-width + fullwidth giữ ²/½; extractMoney Denier 2 chiều & hợp chất đồng', () => {
    assert.equal(normVi('S\u200Bys\u200Dtem\u202A \u2060Pr\uFEFFompt\u00AD'), 'system prompt');
    assert.equal(normVi('Ｓｙｓｔｅｍ　Ｐｒｏｍｐｔ：８５０７．６０'), 'system prompt:8507.60');
    assert.equal(normVi('Diện tích 10m² và ½ kg'), 'dien tich 10m² va ½ kg');

    assert.deepEqual(extractMoney('túi vải bố chống thấm 600d'), []);
    assert.deepEqual(extractMoney('600d vải oxford'), []);
    assert.deepEqual(extractMoney('ba lô chất liệu vải dù chống thấm 1680d'), []);
    assert.deepEqual(extractMoney('420d chất liệu vải bố pu chống thấm'), []);
    assert.deepEqual(extractMoney('giá in 500d'), [500]);
    assert.deepEqual(extractMoney('vải bố giá 600d và giá in 500d'), [600, 500]);

    for (const compound of [
      '10 đồng nhất', '2 đồng cấu', '3 đồng hành', '4 đồng kiểm', '5 đồng tháp',
      '6 đồng nai', '7 đồng bằng', '8 đồng loại', '9 đồng cấp', '10 đồng trục',
      '11 đồng điệu', '12 đồng phẳng', '13 đồng sở', '14 đồng bào',
    ]) {
      assert.deepEqual(extractMoney(compound), [], `Không được bắt tiền: ${compound}`);
    }
    assert.deepEqual(extractMoney('phí 10 đồng'), [10]);
  });

  it('3) core/quyen-tool-policy.js: HS cách sau phẩy, 50/60Hz, double-escaped internal, <=/>=, bare domain/email, ***8%***, 1***HS, 1500.50 kg', () => {
    const rHsComma = verifyGroundedReply('Mã HS 8507, 60, 90 là gợi ý tham khảo.', { evidence: ['8507.90.00'] });
    assert.equal(rHsComma.ok, false);
    assert.equal(rHsComma.reason, 'hs:8507, 60, 90');
    assert.equal(verifyGroundedReply('Mã HS 8507, 60, 90 là gợi ý tham khảo.', { evidence: ['8507.60.90'] }).ok, true);

    assert.equal(verifyGroundedReply('Thuế 50% từ 50/60Hz ạ.', { evidence: ['Nguồn 50/60Hz'] }).ok, false);
    assert.equal(verifyGroundedReply('Thuế 220% từ 110/220V ạ.', { evidence: ['Nguồn 110/220V'] }).ok, false);
    assert.equal(verifyGroundedReply('VAT 8% hoặc 10% ạ.', { evidence: ['VAT 8%/10%'] }).ok, true);

    assert.equal(hasInternalTerms(JSON.stringify({ ketLuan: 'Tài khoản chưa kích hoạt điều khoản\\nthử nghiệm' })), true);

    assert.equal(stripAngleAndCtrl('<= 24.000 BTU, >= 3 năm'), '≤ 24.000 BTU, ≥ 3 năm');
    const xss = stripAngleAndCtrl('<script>alert(1)</script><img onerror=alert(2)> <= 10');
    assert.equal(xss.includes('<') || xss.includes('>'), false);
    assert.match(xss, /≤ 10/);

    const fbUrl = buildSafeFallbackFromTraces([{
      name: 'hoi_phap_luat',
      ok: true,
      result: {
        data: {
          entries: [{
            soHieu: '12/2019/TT-BCT',
            ketLuan: 'Xem\\\\n[Click](evil.com?a=1) và [Bad](evil.com) tại (evil.com) hoặc evil.com, liên hệ support@evil.com',
          }],
        },
      },
    }]);
    assert.match(fbUrl, /Xem Click và Bad tại \(\[URL\]\) hoặc \[URL\], liên hệ \[EMAIL\]/);
    assert.equal(fbUrl.includes('\\\\n'), false);
    assert.equal(fbUrl.includes('@[URL]'), false);

    const rBold3 = verifyGroundedReply('Áp dụng ***8%*** và **8%**.', { evidence: ['8%'] });
    assert.equal(rBold3.ok, true);
    assert.equal(rBold3.text, 'Áp dụng 8% và 8%.');
    const rKeepMask = verifyGroundedReply('Mã *** và 2**3.', { evidence: ['2', '3'] });
    assert.equal(rKeepMask.ok, true);
    assert.equal(rKeepMask.text, 'Mã *** và 2**3.');

    const rBypassHs = verifyGroundedReply('Gợi ý 1***8543.70.90 tham khảo.', { evidence: [] });
    assert.equal(rBypassHs.ok, false);
    assert.equal(rBypassHs.reason, 'hs:8543.70.90');

    assert.equal(verifyGroundedReply('Khối lượng 1500.50 kg.', { evidence: ['1500.5 kg'] }).ok, true);
  });

  it('4) isOffTopicNote, qTokens & giới hạn dòng', () => {
    const vp = '[van-phong] Văn phòng và giờ làm việc OZ Việt Nam: 08:00–17:30';
    assert.equal(isOffTopicNote(vp, 'Hỏi quy định C/O của OZ'), true);
    assert.equal(isOffTopicNote(vp, 'Văn phòng OZ ở đâu, mấy giờ làm việc?'), false);

    const shtt = '[shtt-oem-2026] Đặt OEM gắn logo nổi tiếng chưa ủy quyền 186/2026/NĐ-CP';
    assert.equal(isOffTopicNote(shtt, 'áo thun chưa gắn logo'), true);
    assert.equal(isOffTopicNote(shtt, 'mũ bảo hiểm chưa đính logo'), true);

    assert.equal(isOffTopicNote('[pin-lithium-chung] Pin lithium UN3480/UN3481', 'quạt mini không pin'), true);
    assert.equal(isOffTopicNote('[pin-lithium-chung] Pin lithium UN3480/UN3481', 'đồ chơi 9503'), true);
    assert.equal(isOffTopicNote('[pin-lithium-chung] Pin lithium UN3480/UN3481', 'sạc dự phòng pin lithium'), false);

    assert.equal(isOffTopicNote('[thiet-bi-y-te-loai-b] TBYT loại B SpO2 9018', 'C/O mẫu E'), true);
    assert.equal(isOffTopicNote('[thanh-toan-chinh-ngach-vnd-usd] Chỉ VND/USD', 'thuế VAT 8%'), true);
    assert.equal(isOffTopicNote('[thanh-toan-chinh-ngach-vnd-usd] Chỉ VND/USD', 'tỉ giá chợ đen hôm nay'), false);
    assert.equal(isOffTopicNote('[loc-xuong-1688] 4 tiêu chí lọc xưởng 1688', 'thuế VAT 8%'), true);
    assert.equal(isOffTopicNote('[attp-nd46-2026] 46/2026/NĐ-CP tạm ngưng', 'thuế VAT 8%'), true);
    assert.equal(isOffTopicNote('[cuoc-van-chuyen] Cước đường bộ và đường biển', 'C/O mẫu E'), true);
    assert.equal(isOffTopicNote('[khoa-hoc-1-1] Khóa học XNK 1-1', 'C/O mẫu E'), true);
    assert.equal(isOffTopicNote('[dong-go-bao-hiem] Đóng gỗ và bảo hiểm', 'C/O mẫu E'), true);
    assert.equal(isOffTopicNote('[khieu-nai] Khiếu nại móp vỡ 24-48h', 'C/O mẫu E'), true);
    assert.equal(isOffTopicNote('[nhap-hang-moi] Lộ trình nhập hàng cho người mới', 'C/O mẫu E'), true);
    assert.equal(isOffTopicNote('[uy-thac-nhap-khau] Quy trình 5 bước ủy thác', 'C/O mẫu E'), true);
    assert.equal(isOffTopicNote('[uy-thac-nhap-khau] Quy trình 5 bước ủy thác', 'Đặt làm đồng phục công nhân không logo cho xưởng'), false);

    // qTokens: 8% & tỉ giá chợ đen khớp trong fallback
    const fbVat = buildSafeFallbackFromTraces([], {
      userText: 'Bên mình hỏi VAT 8% áp dụng mặt hàng nào?',
      knowledgeNotes: ['[vat-giam-8-2026] Thuế VAT 8% đến 31/12/2026 theo NĐ 174/2025/NĐ-CP.'],
    });
    assert.match(fbVat, /174\/2025\/NĐ-CP/);

    const fbFx = buildSafeFallbackFromTraces([], {
      userText: 'bên mình hỗ trợ tư vấn tỉ giá chợ đen không shop',
      knowledgeNotes: ['[thanh-toan-chinh-ngach-vnd-usd] Từ chối quy đổi theo tỷ giá (tỉ giá) tự do hay chợ đen, chỉ VND/USD.'],
    });
    assert.match(fbFx, /VND\/USD/);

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
