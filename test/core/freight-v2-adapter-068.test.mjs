import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createFreightNeuralAdapter } from '../../core/freight-neural-adapter.js';
import { decide } from '../../core/gate-decide.js';

const V2_SAMPLE_RES = {
  ok: true,
  quan_tri_du_lieu: { phien_ban_hop_dong: '2026-12-v2' },
  options: [
    {
      kind: 'LCL',
      carrier: 'OZ Gom cont ủy thác (bộ)',
      total_days: 10,
      total_price_vnd: 1852000,
      don_gia_kg_vnd: 73932,
      don_gia_cbm_vnd: 12346667,
    },
    {
      kind: 'LCL',
      carrier: 'OZ RAIL (hàng lẻ)',
      total_days: 8,
      total_price_vnd: 6668000,
      don_gia_kg_vnd: 266720,
      don_gia_cbm_vnd: 44453333,
    },
  ],
  de_xuat_nhanh: {
    re_nhat: { carrier: 'OZ Gom cont ủy thác (bộ)', total_price_vnd: 1852000, total_days: 10 },
  },
};

test('Spec 068: gửi payload chuẩn hợp đồng v2 (from/to/mode=land/weight_kg/volume_cbm) và chuẩn hóa response v2', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, async json() { return V2_SAMPLE_RES; } };
  };
  const adapter = createFreightNeuralAdapter({ apiUrl: 'https://rate.uythacnhapkhau.com', apiToken: 'tok-v2', fetchImpl });
  const q = await adapter.quote({
    route: 'Quảng Châu → Hà Nội',
    origin: 'Quảng Châu',
    dest: 'Hà Nội',
    mode: 'road',
    weightKg: 25,
    volumeCbm: null,
    isFormal: true,
  });

  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, 'https://rate.uythacnhapkhau.com/api/mcp/tinh-nhanh');
  assert.equal(seen[0].body.mode, 'land', 'mode=road phải ánh xạ sang mode=land của v2');
  assert.equal(seen[0].body.from, 'Quảng Châu');
  assert.equal(seen[0].body.to, 'Hà Nội');
  assert.equal(seen[0].body.weight_kg, 25);
  assert.ok(Number.isFinite(seen[0].body.volume_cbm) && seen[0].body.volume_cbm > 0, 'volume_cbm phải > 0 khi v2 yêu cầu bắt buộc');

  assert.equal(q.ok, true);
  assert.equal(q.source, 'oz-freight-api');
  assert.equal(q.kind, 'kg');
  assert.equal(q.unitPrice, 73932);
  assert.equal(q.totalVnd, 1852000);
  assert.match(q.tierLabel, /OZ Gom cont ủy thác/);

  const gate = decide({
    kind: 'reply',
    text: `Đơn giá ${q.unitPrice.toLocaleString('vi-VN')} đ/kg, tổng cước ${q.totalVnd.toLocaleString('vi-VN')} đ.`,
    inReplyToAt: '2026-12-09T02:00:00.000Z',
    pack: { id: 'cskh', moneyCheck: true },
    evidence: q.evidence,
  }, { now: '2026-12-09T02:00:05.000Z' });
  assert.equal(gate.decision, 'send');
});

test('Spec 068: báo giá v2 theo m3 dùng don_gia_cbm_vnd & không gọi HTTP khi thiếu cả kg/m3', async () => {
  let called = 0;
  const fetchImpl = async (_url, init) => {
    called += 1;
    const b = JSON.parse(init.body);
    assert.equal(b.mode, 'sea');
    assert.equal(b.volume_cbm, 4);
    assert.ok(b.weight_kg > 0);
    return {
      ok: true, status: 200,
      async json() {
        return {
          ok: true,
          kind: 'LCL',
          options: [{ kind: 'LCL', carrier: 'OZ Biển', total_days: 12, total_price_vnd: 9600000, don_gia_cbm_vnd: 2400000 }],
        };
      },
    };
  };
  const adapter = createFreightNeuralAdapter({ apiUrl: 'https://rates.uythacnhapkhau.com'.replace('rates.', 'rate.'), apiToken: 'tok', fetchImpl });
  const cbmQ = await adapter.quote({ weightKg: null, volumeCbm: 4, mode: 'sea', origin: 'Quảng Châu', dest: 'TP.HCM' });
  assert.equal(cbmQ.kind, 'cbm', 'Không được để lộ kind=LCL từ payload ngoài tập hợp lệ (kg|cbm|min|general)');
  assert.equal(cbmQ.unitPrice, 2400000);
  assert.equal(cbmQ.totalVnd, 9600000);

  let mcpCalled = 0;
  const mcp = { callTool: async () => { mcpCalled += 1; return { ok: true, unitPriceVnd: 1000, totalVnd: 1000 }; } };
  const genQ = await adapter.quote({ weightKg: null, volumeCbm: null, dest: 'Hà Nội' }, { tools: new Set(['tinh_cuoc_nhanh']), mcp });
  assert.equal(called, 1, 'Không được gọi HTTP khi thiếu cả weightKg lẫn volumeCbm');
  assert.equal(mcpCalled, 0, 'Không được gọi MCP khi thiếu cả weightKg lẫn volumeCbm');
  assert.equal(genQ.kind, 'general');
  assert.equal(genQ.source, 'local-table');

  const lines = fs.readFileSync(new URL('../../core/freight-neural-adapter.js', import.meta.url), 'utf8').split('\n').length - 1;
  assert.ok(lines < 160, `core/freight-neural-adapter.js phải < 160 dòng (hiện ${lines})`);
});
