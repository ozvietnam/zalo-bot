import test from 'node:test';
import assert from 'node:assert/strict';
import { createFreightNeuralAdapter } from '../../core/freight-neural-adapter.js';
import { createCskhPack } from '../../packs/cskh/index.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';
import { createOzStateGraph } from '../../core/oz-state-graph.js';
import { decide } from '../../core/gate-decide.js';

const V2_FORMAL_RES = {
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
  ],
  de_xuat_nhanh: {
    re_nhat: { carrier: 'OZ Gom cont ủy thác (bộ)', total_price_vnd: 1852000, total_days: 10 },
  },
};

const NOW_ISO = '2026-12-09T12:30:00.000Z';
const REPLY_AT = '2026-12-09T12:29:55.000Z';

function makeRecorder(resJson = V2_FORMAL_RES, { fail = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    if (fail) return { ok: false, status: 503, async json() { return { ok: false }; } };
    return { ok: true, status: 200, async json() { return resJson; } };
  };
  return { calls, fetchImpl };
}

test('Spec 071 Ca 1: < 100 kg không khối & không từ khóa chính ngạch giữ local-table (0 HTTP call)', async () => {
  const rec = makeRecorder();
  const adapter = createFreightNeuralAdapter({ apiUrl: 'https://rate.uythacnhapkhau.com', apiToken: 'tok', fetchImpl: rec.fetchImpl });

  const q05 = await adapter.quote({ weightKg: 0.5, origin: 'Quảng Châu', dest: 'Hà Nội' });
  assert.equal(q05.source, 'local-table');
  assert.equal(q05.kind, 'min');
  assert.equal(q05.totalVnd, 35000);

  const q25 = await adapter.quote({ weightKg: 25, origin: 'Quảng Châu', dest: 'Hà Nội', rawText: 'Báo cước 25kg quần áo Quảng Châu về Hà Nội' });
  assert.equal(q25.source, 'local-table');
  assert.equal(q25.unitPrice, 25650);
  assert.equal(q25.totalVnd, 641250);

  const q99 = await adapter.quote({ weightKg: 99.9, origin: 'Quảng Châu', dest: 'Hà Nội' });
  assert.equal(q99.source, 'local-table');
  assert.equal(rec.calls.length, 0, 'Đơn < 100 kg thường tuyệt đối không được gọi HTTP OZ_RATES_URL');
});

test('Spec 071 Ca 2: >= 100 kg (biên 100 kg và 120 kg) gọi sống POST /api/mcp/tinh-nhanh', async () => {
  const rec = makeRecorder({
    ok: true,
    options: [{ kind: 'LCL', carrier: 'OZ Bộ v2', total_days: 7, total_price_vnd: 2500000, don_gia_kg_vnd: 25000 }],
  });
  const adapter = createFreightNeuralAdapter({ apiUrl: 'https://rate.uythacnhapkhau.com', apiToken: 'tok', fetchImpl: rec.fetchImpl });

  const q100 = await adapter.quote({ weightKg: 100, origin: 'Quảng Châu', dest: 'Hà Nội' });
  const q120 = await adapter.quote({ weightKg: 120, origin: 'Quảng Châu', dest: 'Hà Nội' });

  assert.equal(rec.calls.length, 2);
  assert.equal(q100.source, 'oz-freight-api');
  assert.equal(q100.totalVnd, 2500000);
  assert.equal(q120.source, 'oz-freight-api');
});

test('Spec 071 Ca 3: < 100 kg kèm từ khóa chính ngạch / mở tờ khai / tờ khai / gom cont gọi sống v2', async () => {
  const rec = makeRecorder();
  const adapter = createFreightNeuralAdapter({ apiUrl: 'https://rate.uythacnhapkhau.com', apiToken: 'tok', fetchImpl: rec.fetchImpl });

  for (const phrase of [
    'Báo cước 25kg đi chính ngạch Quảng Châu về Hà Nội',
    'Cước 25kg mở tờ khai Quảng Châu về Hà Nội',
    'Gửi 25kg có TO KHAI Quảng Châu về Hà Nội',
    'Báo cước 25kg gom cont Quảng Châu về Hà Nội',
  ]) {
    const q = await adapter.quote({ weightKg: 25, origin: 'Quảng Châu', dest: 'Hà Nội', rawText: phrase });
    assert.equal(q.source, 'oz-freight-api', `Cụm "${phrase}" phải gọi oz-freight-api v2`);
    assert.equal(q.totalVnd, 1852000);
  }
  const qFlag = await adapter.quote({ weightKg: 25, origin: 'Quảng Châu', dest: 'Hà Nội', isFormal: true });
  assert.equal(qFlag.source, 'oz-freight-api');
  assert.equal(rec.calls.length, 5);
});

test('Spec 071 Ca 4: volumeCbm > 0 gọi sống oz-freight-api v2 dù không có weightKg', async () => {
  const rec = makeRecorder({
    ok: true,
    options: [{ kind: 'LCL', carrier: 'OZ Biển', total_days: 12, total_price_vnd: 3600000, don_gia_cbm_vnd: 2400000 }],
  });
  const adapter = createFreightNeuralAdapter({ apiUrl: 'https://rate.uythacnhapkhau.com', apiToken: 'tok', fetchImpl: rec.fetchImpl });

  const q = await adapter.quote({ weightKg: null, volumeCbm: 1.5, mode: 'sea', origin: 'Quảng Châu', dest: 'TP.HCM' });
  assert.equal(rec.calls.length, 1);
  assert.equal(q.source, 'oz-freight-api');
  assert.equal(q.kind, 'cbm');
  assert.equal(q.totalVnd, 3600000);
});

test('Spec 071 Ca 5: fallback êm về local-table khi HTTP lỗi trên đơn >= 100 kg hoặc chính ngạch', async () => {
  const rec = makeRecorder(V2_FORMAL_RES, { fail: true });
  const adapter = createFreightNeuralAdapter({ apiUrl: 'https://rate.uythacnhapkhau.com', apiToken: 'tok', fetchImpl: rec.fetchImpl, log: { warn() {} } });

  const q = await adapter.quote({ weightKg: 100, origin: 'Quảng Châu', dest: 'Hà Nội', isFormal: true });
  assert.equal(rec.calls.length, 1);
  assert.equal(q.source, 'local-table');
  assert.equal(q.unitPrice, 22000);
  assert.equal(q.totalVnd, 2200000);

  const errAdapter = createFreightNeuralAdapter({
    apiUrl: 'https://rate.uythacnhapkhau.com',
    fetchImpl: async () => { throw new Error('network timeout'); },
    log: { warn() {} },
  });
  const qNetErr = await errAdapter.quote({ weightKg: 25, origin: 'Quảng Châu', dest: 'Hà Nội', isFormal: true });
  assert.equal(qNetErr.source, 'local-table');
  assert.equal(qNetErr.totalVnd, 641250);
});

test('Spec 071 Ca 6: E2E ReceptionistBrain + CskhPack + moneyCheck + StateGraph theo Phương án B', async () => {
  const rec = makeRecorder();
  const freightAdapter = createFreightNeuralAdapter({ apiUrl: 'https://rate.uythacnhapkhau.com', apiToken: 'tok', fetchImpl: rec.fetchImpl });
  const brain = createReceptionistBrain({ agentEnabled: false });
  const brainDecisions = new Map();
  const pack = createCskhPack({ enabled: true, freightAdapter, brainDecisions });
  const makeCtx = () => {
    let sess = {};
    return {
      cskhEnabled: true,
      session: { get: () => sess, set: (p) => { sess = { ...sess, ...p }; } },
      now: () => new Date(NOW_ISO),
      log: { error() {}, warn() {} },
    };
  };

  // 1) 25 kg thường -> local-table (641.250), 0 HTTP call
  const msg25 = 'Báo cước 25kg quần áo Quảng Châu về Hà Nội';
  const d25 = await brain.decide({ text: msg25 });
  assert.equal(d25.intent, 'cskh_rule');
  brainDecisions.set('t-25', d25);
  const res25 = await pack.handle({ turnId: 't-25', convId: 'c-1', channel: 'web-chat', text: msg25 }, makeCtx());
  assert.equal(rec.calls.length, 0);
  assert.match(res25.replies[0].text, /641\.250/);
  assert.equal(decide({ kind: 'reply', text: res25.replies[0].text, inReplyToAt: REPLY_AT, pack: { id: 'cskh', moneyCheck: true }, evidence: res25.evidence }, { now: NOW_ISO }).decision, 'send');

  // 2) 25 kg chính ngạch / mở tờ khai / gom cont + 100 kg -> oz-freight-api v2 (1.852.000)
  for (const [idx, msg] of [
    'Báo cước 25kg quần áo đi chính ngạch Quảng Châu về Hà Nội',
    'Cước 25kg mở tờ khai Quảng Châu về Hà Nội',
    'Cước 25kg gom cont Quảng Châu về Hà Nội',
    'Báo cước 100kg quần áo Quảng Châu về Hà Nội',
  ].entries()) {
    const turnId = `t-formal-${idx}`;
    const d = await brain.decide({ text: msg });
    assert.equal(d.intent, 'cskh_rule', `Câu "${msg}" phải định tuyến cskh_rule`);
    brainDecisions.set(turnId, d);
    const r = await pack.handle({ turnId, convId: `c-f-${idx}`, channel: 'web-chat', text: msg }, makeCtx());
    assert.match(r.replies[0].text, /1\.852\.000/, `Câu "${msg}" phải lấy giá v2 1.852.000`);
    const g = decide({ kind: 'reply', text: r.replies[0].text, inReplyToAt: REPLY_AT, pack: { id: 'cskh', moneyCheck: true }, evidence: r.evidence }, { now: NOW_ISO });
    assert.equal(g.decision, 'send', `Câu "${msg}" phải vượt moneyCheck`);
  }
  assert.equal(rec.calls.length, 4);

  // 3) StateGraph cũng truyền rawText cho Phương án B
  const sgCallsBefore = rec.calls.length;
  const graph = createOzStateGraph({
    classify: async () => ({ itemName: 'áo khoác 25kg đi chính ngạch', resolvedHs8: '6201.40.00', nextAction: null, evidence: ['62014000'] }),
    mcp: {
      async callTool(name, args) {
        if (name === 'tra_thue') return { ok: true, hsCode: args.maHs, taxNkPreferential: 12, taxAcfta: 0, taxVat: 8 };
        if (name === 'tra_thu_tuc_nhap_khau') return { ok: true, hsCode: args.maHs, giayPhep: [] };
        return { ok: true, hsCode: args.maHs };
      },
    },
    freightAdapter,
  });
  const sgOut = await graph.runTurn({ threadId: 'th-071', userMessage: 'Áo khoác 25kg đi chính ngạch từ Trung Quốc thuế mấy % và cước sao?' });
  assert.equal(sgOut.status, 'COMPLETED');
  assert.equal(rec.calls.length, sgCallsBefore + 1);
  assert.match(sgOut.replyText, /1852000/);
});
