// Kiểm thử TDD Spec 022: đồng bộ 32 công cụ MCP Cổng OZ (2026-12-05), giải $ref, fallback khuôn mới & vá XNK-23 + hotline thực địa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  TOOL_TIERS, classifyTool, sanitizeGeminiSchema, selectAgentTools, buildSafeFallbackFromTraces,
} from '../../core/quyen-tool-policy.js';
import { classifySpecialXnk, routeCskh } from '../../packs/cskh/router.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 022: 4 công cụ MCP mới là mien_phi (32 công cụ) & sticky cho câu hỏi pháp luật/dễ nhầm', () => {
  const newFree = ['hoi_phap_luat', 'tra_cap_ma_de_nham', 'tra_truong_khai_chuong', 'nhan_dien_thuong_hieu'];
  assert.equal(Object.keys(TOOL_TIERS).length, 32);
  for (const name of newFree) assert.equal(classifyTool(name), 'mien_phi', `${name} phải là mien_phi`);
  assert.equal(classifyTool('cong_cu_la_chua_khai_bao'), 'tinh_diem');

  const catalog = Object.keys(TOOL_TIERS).map((name) => ({ name, description: name }));
  const legalSel = selectAgentTools(catalog, 'Nghị định 98/2021 quy định pháp luật và cặp mã dễ nhầm', { maxToolsPerTurn: 8 }).map((t) => t.name);
  assert.ok(legalSel.includes('hoi_phap_luat'));
  assert.ok(legalSel.includes('tra_cap_ma_de_nham'));
  const brandSel = selectAgentTools(catalog, 'kiểm tra thương hiệu Gucci và tra trường khai chương 62', { maxToolsPerTurn: 8 }).map((t) => t.name);
  assert.ok(brandSel.includes('nhan_dien_thuong_hieu'));
  assert.ok(brandSel.includes('tra_truong_khai_chuong'));
});

test('Spec 022: sanitizeGeminiSchema giải $ref nội bộ (#/properties/...) và fallback hiểu items/entries/trangThaiHieuLuc/hoi_phap_luat', () => {
  const clean = sanitizeGeminiSchema({
    type: 'object',
    properties: {
      maKhai: { type: 'string', description: 'Mã HS khai báo 8 số' },
      maHaiQuan: { anyOf: [{ $ref: '#/properties/maKhai' }, { type: 'null' }] },
    },
    required: ['maKhai'],
  });
  assert.equal(clean.properties.maHaiQuan.type, 'STRING');
  assert.match(clean.properties.maHaiQuan.description || '', /8 số/);

  const fbVb = buildSafeFallbackFromTraces([{
    name: 'tra_hieu_luc_van_ban', ok: true,
    result: { data: { items: [{ soHieu: '128/2020/NĐ-CP', trangThaiHieuLuc: 'THAY_THE_BOI', biThayTheBoi: ['169/2026/NĐ-CP'] }] } },
  }], { userText: '128/2020 còn hiệu lực không' });
  assert.match(fbVb, /128\/2020\/NĐ-CP/);
  assert.match(fbVb, /169\/2026\/NĐ-CP/);

  const fbPair = buildSafeFallbackFromTraces([{
    name: 'tra_cap_ma_de_nham', ok: true,
    result: { data: { entries: [{ id: 'DD-06', nameVi: 'Máy tăm nước cá nhân', correctHs: ['8509.80.90'] }] } },
  }], { userText: 'máy tăm nước' });
  assert.match(fbPair, /8509\.80\.90/);

  const fbLaw = buildSafeFallbackFromTraces([{
    name: 'hoi_phap_luat', ok: true,
    result: { data: { tomTatNhap: [{ soHieu: '128/2020/NĐ-CP', dieu: 'Điều 8', tomTat: 'Vi phạm quy định khai hải quan.' }] } },
  }], { userText: '128/2020 Điều 8' });
  assert.match(fbLaw, /128\/2020\/NĐ-CP/);
  assert.match(fbLaw, /Điều 8/);
  const fbEmptyLaw = buildSafeFallbackFromTraces([{
    name: 'hoi_phap_luat', ok: true, result: { data: { tomTatNhap: [{}] } },
  }], { userText: 'hỏi trống' });
  assert.equal(fbEmptyLaw.includes('Pháp luật hải quan (hoi_phap_luat)'), false);
});

test('Spec 022: XNK-23 quy đổi VND -> RMB không bị chot-uy-thac cướp luồng & askGemini nhận HOTLINE cấu hình', async () => {
  const q = 'Quy đổi tiền cọc khách VND sang tiền hàng RMB khi nhập ủy thác thế nào?';
  assert.equal(classifySpecialXnk(q, q), 'legal');
  assert.equal(routeCskh({ text: q, channel: 'web-chat' }), null);

  for (const safe of [
    'Tôi muốn thuê OZ nhập ủy thác thanh toán VND cho hợp đồng quốc tế',
    'Chuyển tiền VND thanh toán thực tế cho xưởng TQ khi ủy thác',
    'Báo cước 20kg quốc tế trả bằng VND thực tế hết bao nhiêu',
  ]) {
    assert.notEqual(routeCskh({ text: safe, channel: 'web-chat' }), null, `Không được đẩy về legal sai: ${safe}`);
  }

  let sentPrompt = '';
  const brain = createReceptionistBrain({
    apiKey: 'fake-key',
    hotline: '0911 222 333',
    fetchImpl: async (_url, init) => {
      sentPrompt = JSON.parse(init.body).contents[0].parts[0].text;
      return {
        ok: true, status: 200,
        async json() {
          return { candidates: [{ content: { parts: [{ text: '{"intent":"chat_le_tan","reply":"Dạ hotline chính thức OZ Việt Nam là 0911 222 333 ạ."}' }] } }] };
        },
      };
    },
  });
  const dec = await brain.decide({ text: 'Số hotline liên hệ trực tiếp OZ Việt Nam là số nào ạ' });
  assert.match(sentPrompt, /0911 222 333/);
  assert.match(dec.reply, /0911 222 333/);

  for (const [rel, cap] of [['core/quyen-tool-policy.js', 230], ['packs/cskh/router.js', 220], ['core/receptionist-brain.js', 300]]) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines < cap, `${rel} dài ${lines} dòng (phải < ${cap})`);
  }
});
