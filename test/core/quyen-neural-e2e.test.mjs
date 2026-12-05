// Test tích hợp xuyên mạch Bộ Não & Hệ Thần Kinh Bé Quyên (T1305, Spec 013).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeMcp } from '../helpers/fakes.mjs';

async function waitFor(fn, timeoutMs = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('waitFor timed out');
}

function makeRichMcp() {
  return fakeMcp({
    tim_ma_hs: async () => ({
      ok: true,
      results: [{ hsCode: '84137090', nameVi: 'Bơm ly tâm khác', mfn: '0%', vat: '8%' }],
    }),
    tra_thue: async (args) => ({
      ok: true,
      hsCode: args.maHs || '84137090',
      xuatXu: args.xuatXu || 'CN',
      taxNkPreferential: args.xuatXu === 'JP' ? '0%' : '0%',
      taxVat: '8%',
      acfta: args.xuatXu === 'CN' ? { forOrigin: { eligible: true, rate: '0%' } } : null,
      vjepta: args.xuatXu === 'JP' ? { rate: '0%' } : null,
    }),
    tra_thu_tuc_nhap_khau: async (args) => ({
      ok: true,
      hsCode: args.maHs || '84137090',
      giayPhep: [],
      warnings: { summary: 'Suy đoán AI chưa kiểm chứng', nhanAi: 'AI_CHUA_KIEM' },
    }),
    phan_loai_hs: async (args) => ({
      ok: true,
      trangThai: 'DANG_XU_LY',
      maLuot: 'T1305-JOB-1',
      tenHang: args.tenHang || 'Bơm nước',
    }),
    ket_qua_phan_loai: async () => ({
      ok: true,
      trangThai: 'HOAN_THANH',
      maHs: '84137090',
      tenHang: 'Bơm ly tâm',
    }),
  }, {
    extraTools: [
      { name: 'tim_ma_hs', description: 'Tìm mã HS theo từ khóa', inputSchema: { type: 'object', properties: { tuKhoa: { type: 'string' } }, required: ['tuKhoa'] } },
      { name: 'tra_thu_tuc_nhap_khau', description: 'Tra giấy phép thủ tục nhập khẩu', inputSchema: { type: 'object', properties: { maHs: { type: 'string' } }, required: ['maHs'] } },
      { name: 'tra_hieu_luc_van_ban', description: 'Tra hiệu lực văn bản pháp luật', inputSchema: { type: 'object', properties: { soHieu: { type: 'array', items: { type: 'string' } } } } },
    ],
  });
}

async function startNeuralDemo(t, opts = {}) {
  const { createWebchatDemoApp } = await import('../../services/webchat-demo/server.js');
  const mediaDir = mkdtempSync(join(tmpdir(), 'oz-t1305-'));
  const mcp = opts.mcp ?? makeRichMcp();
  const app = await createWebchatDemoApp({
    dbPath: ':memory:', mediaDir, debounceMs: 15, adminToken: 't1305-admin',
    demoPanel: true, requireVisitorToken: false,
    quietHours: false, geminiKey: opts.geminiKey ?? '', mcp,
    brainFetch: opts.brainFetch, agentFetch: opts.agentFetch, freightFetch: opts.freightFetch,
    aiLiveKey: opts.aiLiveKey ?? 'live-secret-123', allowDemoAiLive: false,
    log: { info() {}, warn() {}, error() {}, log() {} },
  });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(async () => { await app.close(); rmSync(mediaDir, { recursive: true, force: true }); });
  return { app, mcp, base: `http://127.0.0.1:${app.server.address().port}` };
}

async function postWeb(base, visitorId, text) {
  return fetch(`${base}/api/webchat/messages`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId, text }),
  }).then((r) => r.json());
}

test('T1305 E2E: câu gộp đa công cụ (0 điểm) → nối mạch đổi sang Nhật → nối mạch báo cước oz-freight-api', async (t) => {
  let turnPhase = 0;
  let round = 0;
  const seenSignatures = [];
  const fakeAgentFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    round++;
    for (const c of body.contents || []) {
      for (const p of c.parts || []) {
        if (p.thoughtSignature) seenSignatures.push(p.thoughtSignature);
      }
    }
    if (turnPhase === 0) {
      if (round === 1) {
        return new Response(JSON.stringify({
          candidates: [{ content: { role: 'model', parts: [{ thought: true, text: 'tìm mã' }, { functionCall: { name: 'tim_ma_hs', args: { tuKhoa: 'máy bơm nước ly tâm' } }, thoughtSignature: 'sig-r1' }] } }],
        }), { status: 200 });
      }
      if (round === 2) {
        return new Response(JSON.stringify({
          candidates: [{ content: { role: 'model', parts: [
            { functionCall: { name: 'tra_thue', args: { maHs: '84137090', xuatXu: 'CN' } }, thoughtSignature: 'sig-r2' },
            { functionCall: { name: 'tra_thu_tuc_nhap_khau', args: { maHs: '84137090' } } },
          ] } }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ máy bơm nước ly tâm gợi ý mã 8413.70.90: thuế NK MFN 0% (ACFTA 0%), VAT 8% và hiện chưa thấy yêu cầu giấy phép bắt buộc ạ.' }] } }],
      }), { status: 200 });
    }
    if (round === 4) {
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'tra_thue', args: { maHs: '84137090', xuatXu: 'JP' } }, thoughtSignature: 'sig-jp' }] } }],
      }), { status: 200 });
    }
    return new Response(JSON.stringify({
      candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ nếu nhập từ Nhật cho mã gợi ý 8413.70.90 thì thuế NK ưu đãi là 0% và VAT 8% ạ.' }] } }],
    }), { status: 200 });
  };
  const fakeFreightFetch = async () => new Response(JSON.stringify({
    ok: true, unitPriceVnd: 22500, totalVnd: 2700000, tierLabel: '100-500kg (oz-freight)',
  }), { status: 200 });

  const prevUrl = process.env.OZ_RATES_URL;
  process.env.OZ_RATES_URL = 'https://rates.example.test';
  t.after(() => { if (prevUrl === undefined) delete process.env.OZ_RATES_URL; else process.env.OZ_RATES_URL = prevUrl; });

  const { mcp, base } = await startNeuralDemo(t, {
    geminiKey: 'fake-key', agentFetch: fakeAgentFetch, freightFetch: fakeFreightFetch,
  });
  const vid = 'vis_t1305_chain_1';

  await postWeb(base, vid, 'nhập máy bơm nước ly tâm 1.5HP 220V từ TQ thuế bao nhiêu, có cần giấy phép không?');
  const h1 = await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return r.messages.some((m) => m.speaker === 'bot') ? r : null;
  });
  assert.match(h1.messages.at(-1).text, /8413\.70\.90/);
  assert.equal(h1.messages.at(-1).text.includes('AI chưa kiểm chứng'), false);
  assert.equal(mcp.calls.filter((c) => c.name === 'phan_loai_hs').length, 0);
  assert.ok(seenSignatures.includes('sig-r1') && seenSignatures.includes('sig-r2'));

  turnPhase = 1;
  await postWeb(base, vid, 'thế còn nhập từ Nhật thì thuế sao em?');
  const h2 = await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return r.messages.filter((m) => m.speaker === 'bot').length >= 2 ? r : null;
  });
  assert.ok(mcp.calls.some((c) => c.name === 'tra_thue' && c.args.xuatXu === 'JP'));
  assert.match(h2.messages.at(-1).text, /Nhật|8413\.70\.90/);

  await postWeb(base, vid, 'lô này 120kg từ Quảng Châu về Hà Nội cước bao nhiêu?');
  const h3 = await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return r.messages.filter((m) => m.speaker === 'bot').length >= 3 ? r : null;
  });
  const freightReply = h3.messages.at(-1).text;
  assert.match(freightReply, /2\.700\.000/);
  assert.match(freightReply, /máy bơm/i);
});

test('T1305 E2E: FTS5 tri thức C/O mẫu E, /demo-api/neural-status & cầu POST /api/brain/ai-live-v1', async (t) => {
  const { base } = await startNeuralDemo(t, { aiLiveKey: 'secret-live-99' });

  const status = await fetch(`${base}/demo-api/neural-status`).then((r) => r.json());
  assert.equal(status.ok, true);
  assert.equal(status.knowledgeCards, 22);
  assert.equal(status.aiLiveBridgeReady, true);
  assert.ok(status.mcpToolCount >= 5);

  const vid = 'vis_t1305_rag_1';
  await postWeb(base, vid, 'C/O mẫu E cần điều kiện gì để hưởng ưu đãi?');
  const h = await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return r.messages.some((m) => m.speaker === 'bot') ? r : null;
  });
  assert.match(h.messages.at(-1).text, /ACFTA|C\/O mẫu E/i);

  const unauth = await fetch(`${base}/api/brain/ai-live-v1`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hopDong: 'ai-live-v1', kenh: 'live', cauHoi: 'C/O mẫu E là gì?' }),
  });
  assert.equal(unauth.status, 401);

  const okLive = await fetch(`${base}/api/brain/ai-live-v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-live-99' },
    body: JSON.stringify({ hopDong: 'ai-live-v1', kenh: 'web-1-1', cauHoi: 'C/O mẫu E và số 0912345678', phienKey: 'abc123def456' }),
  }).then((r) => r.json());
  assert.equal(okLive.ok, true);
  assert.equal(okLive.hopDong, 'ai-live-v1');
  assert.equal(okLive.vanBanHienThi.includes('0912345678'), false);
  assert.ok(okLive.loiNoi.length > 10);
});

test('T1305 E2E (FR-004): đề xuất công cụ tính điểm hỏi trước — khách gõ "ok" mới gọi phan_loai_hs và trả kết quả việc nền qua onJobResult', async (t) => {
  const fakeAgentFetch = async () => new Response(JSON.stringify({
    candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'phan_loai_hs', args: { tenHang: 'Cảm biến quang Omron E3Z' } }, thoughtSignature: 'sig-paid' }] } }],
  }), { status: 200 });

  const { app, mcp, base } = await startNeuralDemo(t, { geminiKey: 'fake-key', agentFetch: fakeAgentFetch });
  const vid = 'vis_t1305_paid_1';

  await postWeb(base, vid, 'kiểm tra thuế và giấy phép cảm biến quang Omron E3Z');
  const h1 = await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return r.messages.some((m) => m.speaker === 'bot') ? r : null;
  });
  assert.equal(mcp.calls.filter((c) => c.name === 'phan_loai_hs').length, 0);
  assert.match(h1.messages.at(-1).text, /tính điểm|đồng ý|ok/i);

  await postWeb(base, vid, 'ok');
  const h2 = await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return r.messages.filter((m) => m.speaker === 'bot').length >= 2 ? r : null;
  });
  assert.equal(mcp.calls.filter((c) => c.name === 'phan_loai_hs').length, 1);
  assert.match(h2.messages.at(-1).text, /đã gửi yêu cầu|1–3 phút/i);

  // Mô phỏng tới hạn việc nền -> packs/cskh.onJobResult gọi ket_qua_phan_loai & đẩy kết quả về cho khách
  const dueRows = app.store.jobs.due('2099-01-01T00:00:00.000Z');
  assert.equal(dueRows.length, 1);
  app.store.jobs.update(dueRows[0].id, { next_poll_at: new Date(Date.now() - 1000).toISOString() });
  await app.engine.drain();

  const h3 = await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return r.messages.filter((m) => m.speaker === 'bot').length >= 3 ? r : null;
  });
  assert.equal(mcp.calls.filter((c) => c.name === 'ket_qua_phan_loai').length, 1);
  assert.match(h3.messages.at(-1).text, /8413\.70\.90|84137090/);
});

test('T1305 E2E (FR-004): từ chối hoặc đổi chủ đề phải xoá pendingPaidCall & choKhachTraLoi để "ok" sau không gọi nhầm', async (t) => {
  const { verifyGroundedReply } = await import('../../core/quyen-tool-policy.js');
  assert.equal(verifyGroundedReply('Anh/chị xem thêm nguồn trên 1688.com nhé ạ.', { evidence: ['máy bơm'] }).ok, true);

  const fakeAgentFetch = async () => new Response(JSON.stringify({
    candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'phan_loai_hs', args: { tenHang: 'Van điện từ' } }, thoughtSignature: 'sig-paid-2' }] } }],
  }), { status: 200 });

  const { app, mcp, base } = await startNeuralDemo(t, { geminiKey: 'fake-key', agentFetch: fakeAgentFetch });
  const vid = 'vis_t1305_decline_1';
  const convId = `web:${vid}`;

  await postWeb(base, vid, 'kiểm tra thuế và giấy phép van điện từ');
  await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return r.messages.some((m) => m.speaker === 'bot') ? r : null;
  });
  const nowIso = () => new Date().toISOString();
  assert.equal(app.store.sessions.get(convId, 86400000, nowIso()).choKhachTraLoi, true);

  await postWeb(base, vid, 'không đồng ý');
  const h2 = await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return r.messages.filter((m) => m.speaker === 'bot').length >= 2 ? r : null;
  });
  assert.match(h2.messages.at(-1).text, /huỷ|không gọi|hỗ trợ thêm/i);
  const sessAfterDecline = app.store.sessions.get(convId, 86400000, nowIso());
  assert.equal(sessAfterDecline.pendingPaidCall, null);
  assert.equal(sessAfterDecline.choKhachTraLoi, false);

  await postWeb(base, vid, 'ok');
  await new Promise((r) => setTimeout(r, 120));
  const h3 = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
  assert.equal(h3.messages.filter((m) => m.speaker === 'bot').length, 2);
  assert.equal(mcp.calls.filter((c) => c.name === 'phan_loai_hs').length, 0);

  // Kịch bản đổi chủ đề: hỏi mã HS bật pendingPaidCall -> hỏi cước -> gõ "ok" vẫn không gọi nhầm
  const vid2 = 'vis_t1305_switch_1';
  await postWeb(base, vid2, 'kiểm tra thuế và giấy phép van điện từ');
  await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid2}`).then((x) => x.json());
    return r.messages.some((m) => m.speaker === 'bot') ? r : null;
  });
  await postWeb(base, vid2, 'cước 50kg từ Quảng Châu về Hà Nội bao nhiêu?');
  await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid2}`).then((x) => x.json());
    return r.messages.filter((m) => m.speaker === 'bot').length >= 2 ? r : null;
  });
  const sessAfterSwitch = app.store.sessions.get(`web:${vid2}`, 86400000, nowIso());
  assert.equal(sessAfterSwitch.pendingPaidCall, null);
  assert.equal(sessAfterSwitch.choKhachTraLoi, false);
  await postWeb(base, vid2, 'ok');
  await new Promise((r) => setTimeout(r, 120));
  const hSwitch = await fetch(`${base}/api/webchat/messages?visitorId=${vid2}`).then((x) => x.json());
  assert.equal(hSwitch.messages.filter((m) => m.speaker === 'bot').length, 2);
  assert.equal(mcp.calls.filter((c) => c.name === 'phan_loai_hs').length, 0);
});
