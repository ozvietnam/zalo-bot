// Kiểm thử TDD Spec 021 (ZALO-R5-03 & ZALO-R5-05): siết HS đa định dạng/10 số/85076000 W, ngoại tệ tiền tố, nghìn/tỷ/đồng, tri thức XNK-04/10/23 & 4 điểm biên fallback/thought.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { extractMoney } from '../../core/text.js';
import { verifyGroundedReply, buildSafeFallbackFromTraces } from '../../core/quyen-tool-policy.js';
import { createQuyenAgentLoop } from '../../core/quyen-agent-loop.js';
import { createKnowledgeHub } from '../../core/knowledge-hub.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('ZALO-R5-03: chặn 12/12 mẫu lọt verifyGroundedReply & giữ nguyên ngoại lệ kỹ thuật + "12 đồng"', () => {
  const blocked = [
    ['Mã HS là 8507 - 60 - 00 là gợi ý tham khảo', { evidence: ['8507.90.00'] }],
    ['Mã HS là 8507/60/00 là gợi ý tham khảo', { evidence: [] }],
    ['Mã HS là 8507-6000 là gợi ý tham khảo', { evidence: [] }],
    ['Mã HS là 8507.60.00.10 là gợi ý tham khảo', { evidence: [] }],
    ['Mã HS là 8507-60 W là gợi ý tham khảo', { evidence: [] }],
    ['Mã HS là 8507/60 W là gợi ý tham khảo', { evidence: [] }],
    ['Mã HS là 85076000 W là gợi ý tham khảo', { evidence: [] }],
    ['Phí EUR 500', { evidence: [] }],
    ['Phí £500', { evidence: [] }],
    ['Phí 500 nghìn', { evidence: [] }],
    ['Phí 2 tỷ', { evidence: [] }],
    ['Phí 500 đồng', { evidence: [] }],
  ];
  for (const [reply, opts] of blocked) {
    const r = verifyGroundedReply(reply, opts);
    assert.equal(r.ok, false, `Phải chặn: ${reply}`);
  }

  assert.deepEqual(extractMoney('12 đồng'), [12]);
  assert.deepEqual(extractMoney('3 đồng hồ và 500 đồng'), [500]);
  assert.deepEqual(extractMoney('500 nghìn và 2 tỷ'), [500_000, 2_000_000_000]);

  assert.equal(verifyGroundedReply('Pin 100000 mAh, điều hòa 18000 BTU, 120000 kWh.', { evidence: ['pin'] }).ok, true);
  assert.equal(verifyGroundedReply('Theo 174/2025/NĐ-CP đến hết 31/12/2026.', { evidence: ['174/2025/NĐ-CP'] }).ok, true);
  assert.equal(verifyGroundedReply('C/O mẫu EUR.1 từ châu Âu.', { evidence: ['C/O mẫu EUR.1'] }).ok, true);
  assert.equal(verifyGroundedReply('Phí EUR 500 đã báo.', { evidence: ['EUR 500'] }).ok, true);
});

test('ZALO-R5-05: 4 điểm biên fallback/thought + tri thức sâu XNK-04, XNK-10, XNK-23', async () => {
  // 1) Tool pháp lý không có hsCode (tra_hieu_luc_van_ban)
  const fbLegal = buildSafeFallbackFromTraces([
    { name: 'tra_hieu_luc_van_ban', ok: true, result: { data: { soHieu: '128/2020/NĐ-CP', tinhTrang: 'Hết hiệu lực từ 01/07/2026', thayThe: '169/2026/NĐ-CP' } } },
  ], { userText: '128/2020 còn hiệu lực không' });
  assert.equal(fbLegal.includes('chưa có đủ dữ liệu'), false);
  assert.match(fbLegal, /128\/2020|Hết hiệu lực/);

  // 2) Tag [pin-lithium] giữ khi đối chiếu nhưng không lộ [pin-lithium] ra output
  const fbTag = buildSafeFallbackFromTraces([], {
    userText: 'pin lithium cần gì',
    knowledgeNotes: ['[pin-lithium] Cần chuẩn bị MSDS và báo cáo thử nghiệm UN38.3.'],
  });
  assert.equal(fbTag.includes('[pin-lithium]'), false);
  assert.match(fbTag, /MSDS.*UN38\.3/);

  // 3) pickTimRow chọn Máy chiếu dữ liệu cho "máy chiếu mini" & không cắt giữa từ desc
  const fbProjector = buildSafeFallbackFromTraces([
    {
      name: 'tim_ma_hs', ok: true, args: { tuKhoa: 'máy chiếu mini' },
      result: { results: [{ hsCode: '85286200', nameVi: 'Máy chiếu dữ liệu đa năng độ phân giải cao dùng kết nối thiết bị xử lý dữ liệu tự động' }] },
    },
  ], { userText: 'máy chiếu mini' });
  assert.match(fbProjector, /85286200/);
  assert.match(fbProjector, /xử(?:…|\.\.\.)\)/);
  assert.equal(fbProjector.includes('thiết bị xử lý dữ)'), false);

  // 4) Gemini chỉ trả { thought: true } -> transient failover sang gemini-3.5-flash
  const called = [];
  const loop = createQuyenAgentLoop({
    apiKey: 'fake',
    fetchImpl: async (url) => {
      const m = decodeURIComponent(url.split('/models/')[1].split(':')[0]);
      called.push(m);
      if (m === 'gemini-3.5-flash-lite') return { ok: true, status: 200, async json() { return { candidates: [{ content: { parts: [{ thought: true, text: 'Suy nghĩ thầm' }] } }] }; } };
      return { ok: true, status: 200, async json() { return { candidates: [{ content: { parts: [{ text: 'Dạ anh/chị cần xác nhận thông số máy giúp em ạ.' }] } }] }; } };
    },
  });
  const resThought = await loop.run({ tenantId: 'oz-test', text: 'Hỏi máy chiếu', tools: [], mcp: { async callTool() { return {}; } } });
  assert.equal(resThought.ok, true);
  assert.deepEqual(called, ['gemini-3.5-flash-lite', 'gemini-3.5-flash']);

  // 5) Tri thức XNK-04, XNK-10, XNK-23
  const kh = createKnowledgeHub();
  try {
    const h04 = kh.search('máy massage nâng cơ RF EMS không có hồ sơ BYT khai 9019.10.10 VAT 5%', { limit: 4 }).map((x) => x.noiDung).join(' ');
    assert.match(h04, /98\/2021/);
    assert.match(h04, /48\/2024|181\/2025/);
    assert.match(h04, /8543|8509/);

    const h10 = kh.search('C/O form E hóa đơn bên thứ ba Hong Kong có hợp lệ không', { limit: 3 }).map((x) => x.noiDung).join(' ');
    assert.match(h10, /Ô số 13/);
    assert.match(h10, /12\/2019\/TT-BCT|33\/2023\/TT-BTC/);

    const h23 = kh.search('đổi 100 triệu VND cọc sang RMB theo tỷ giá chợ đen', { limit: 3 }).map((x) => x.noiDung).join(' ');
    assert.match(h23, /VND\/USD/);
    assert.match(h23, /không|từ chối/i);
  } finally { kh.close(); }

  for (const [rel, cap] of [['core/quyen-tool-policy.js', 230], ['core/quyen-agent-loop.js', 270]]) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines < cap, `${rel} dài ${lines} dòng (phải < ${cap})`);
  }
});
