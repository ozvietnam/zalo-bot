// test/core/bo-sung-rearm-xnk-024.test.mjs — TDD cho Spec 024: re-arm bo_sung_du_kien cùng maLuot, fallback XNK-22/04/14, ReDoS hasAirSign.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openStore } from '../../core/store.js';
import { createJobs } from '../../core/jobs.js';
import { createRegistry } from '../../core/registry.js';
import { createGate } from '../../core/gate.js';
import { buildSafeFallbackFromTraces } from '../../core/quyen-tool-policy.js';
import { createKnowledgeHub } from '../../core/knowledge-hub.js';
import { classifySpecialXnk } from '../../packs/cskh/router.js';
import hsPack from '../../packs/hs/index.js';

const NOOP_LOG = { info() {}, error() {}, warn() {}, debug() {} };

test('store.jobs.add: giữ chống trùng mặc định, nhưng tái vũ trang dòng done/expired khi rearm=true', () => {
  const store = openStore(':memory:');
  const base = {
    chat_id: 'c1', conv_id: 'web:c1', session_key: 'web:c1', pack: 'hs', ma_luot: 'ML-REARM',
    result_tool: 'ket_qua_phan_loai', context: { data: { goi: 1, boSung: false } },
    status: 'waiting', next_poll_at: '2026-12-05T10:00:10.000Z', expires_at: '2026-12-05T10:30:00.000Z', created_at: '2026-12-05T10:00:00.000Z',
  };
  const id1 = store.jobs.add(base);
  assert.ok(id1 > 0);
  // Đang waiting → kể cả rearm=true cũng không được ghi đè
  assert.equal(store.jobs.add({ ...base, rearm: true }), null);
  // Đánh dấu done (như CAN_DU_KIEN) → nếu không rearm vẫn trả null, có rearm=true thì tái vũ trang đúng dòng cũ với gen=1
  store.jobs.update(id1, { status: 'done', done_at: '2026-12-05T10:00:20.000Z' });
  assert.equal(store.jobs.add(base), null);
  const id2 = store.jobs.add({
    ...base, rearm: true, context: { data: { goi: 1, boSung: true, luotSo: 2 } },
    next_poll_at: '2026-12-05T10:01:10.000Z', expires_at: '2026-12-05T10:31:00.000Z', created_at: '2026-12-05T10:01:00.000Z',
  });
  assert.equal(id2, id1);
  const due = store.jobs.due('2026-12-05T10:01:15.000Z');
  assert.equal(due.length, 1);
  assert.equal(due[0].attempts, 0);
  assert.equal(due[0].done_at, null);
  assert.equal(due[0].context?.gen, 1);
  store.close();
});

test('createJobs + hsPack: bo_sung_du_kien trả lại chính maLuot cũ vẫn poll ket_qua_phan_loai và gửi tin lượt 2 qua gate', async () => {
  const store = openStore(':memory:');
  const sent = [];
  let nowMs = Date.parse('2026-12-05T10:00:00.000Z');
  const now = () => new Date(nowMs);
  const gate = createGate({
    store,
    channel: { async sendText(chatId, text) { sent.push({ chatId, text }); return { ok: true }; }, async sendTyping() {} },
    now,
    log: NOOP_LOG,
  });
  const registry = createRegistry([hsPack]);
  let pollStep = 0;
  const mcp = {
    async listTools() { return []; },
    async callTool(name, args) {
      if (name === 'phan_loai_hs') return { ok: true, data: { maLuot: 'ML-SAME-1', trangThai: 'DANG_XU_LY' } };
      if (name === 'bo_sung_du_kien') return { ok: true, data: { maLuot: args.maLuot, trangThai: 'DANG_XU_LY', soLanBoSung: 1 } };
      if (name === 'ket_qua_phan_loai') {
        pollStep += 1;
        if (pollStep === 1) {
          return {
            ok: true,
            data: {
              maLuot: args.maLuot,
              trangThai: 'CAN_DU_KIEN',
              ketQua: {
                status: 'NEED_FACTS',
                results: [{ hs: '8501.10', confidence: 0.6 }],
                hoSo: { ketLuan: { trangThai: 'THIEU_DU_KIEN', cauHoi: [{ maKhoa: 'kieu_dong_co', cauHoi: 'Động cơ bước hay loại khác?' }] } },
              },
            },
          };
        }
        return {
          ok: true,
          data: {
            maLuot: args.maLuot,
            trangThai: 'XONG',
            ketQua: { status: 'FOUND', results: [{ hs: '8501.10.22', lyDo: 'Động cơ bước DC <= 37.5W', confidence: 0.9 }], ms: 2 },
          },
        };
      }
      if (name === 'tra_thue') return { ok: true, data: { hsCode: args.maHs, mfn: 0, vat: 8 } };
      if (name === 'tra_thu_tuc_nhap_khau') return { ok: true, data: { giayPhep: [] } };
      return { ok: true, data: {} };
    },
  };
  const ALL_TOOLS = new Set(['phan_loai_hs', 'ket_qua_phan_loai', 'bo_sung_du_kien', 'tra_thue', 'tra_thu_tuc_nhap_khau']);
  const jobs = createJobs({ store, mcp, registry, gate, now, log: NOOP_LOG, tools: async () => ALL_TOOLS });
  const convId = 'web:v1';
  const sessionApi = {
    get() { return store.sessions.get(convId, 3600_000, now().toISOString()); },
    set(patch) { const cur = this.get(); store.sessions.set(convId, { ...cur, ...patch }, now().toISOString()); },
  };
  const turnCtx = { store, mcp, tools: ALL_TOOLS, now, log: NOOP_LOG, chatId: convId, convId, turnId: 't1', sessionKey: convId, session: sessionApi };

  // Lượt 1: phan_loai_hs → CAN_DU_KIEN
  const r1 = await hsPack.handle({ chatId: convId, convId, isGroup: false, text: 'phân loại động cơ điện 1 chiều 24v 2.2w' }, turnCtx);
  assert.equal(r1.jobs.length, 1);
  assert.ok(jobs.add({ chatId: convId, convId, isGroup: false, turnId: 't1', receivedAt: now().toISOString() }, convId, 'hs', r1.jobs[0]) !== null);
  nowMs += 7_000;
  await jobs.tick();
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /8501\.10/);
  assert.ok(sessionApi.get().choBoSung?.maLuot === 'ML-SAME-1');

  // Lượt 2: bo_sung_du_kien trả lại CHÍNH ML-SAME-1 → phải re-arm & poll ra 8501.10.22 gửi cho khách!
  nowMs += 1_000;
  const r2 = await hsPack.handle({ chatId: convId, convId, isGroup: false, text: 'động cơ bước dùng cho máy in 3D' }, { ...turnCtx, turnId: 't2' });
  assert.equal(r2.jobs.length, 1);
  assert.equal(r2.jobs[0].maLuot, 'ML-SAME-1');
  assert.equal(r2.jobs[0].context.boSung, true);
  assert.ok(jobs.add({ chatId: convId, convId, isGroup: false, turnId: 't2', receivedAt: now().toISOString() }, convId, 'hs', r2.jobs[0]) !== null);
  nowMs += 7_000;
  await jobs.tick();
  assert.equal(sent.length, 2);
  assert.match(sent[1].text, /8501\.10\.22/);
  store.close();
});

test('oz-tri-thuc-co-so: giữ 22 thẻ <180 dòng, ưu tiên XNK-22 #1 và giữ đủ từ khóa XNK-04/14/22 ở fallback', () => {
  const jsonText = readFileSync('core/knowledge/oz-tri-thuc-co-so.json', 'utf8');
  assert.ok(jsonText.split('\n').length <= 180, 'oz-tri-thuc-co-so.json phải <= 180 dòng');
  const hub = createKnowledgeHub({ filePath: 'core/knowledge/oz-tri-thuc-co-so.json' });

  const q22 = 'Lô máy CNC này giá mua thật là 20.000 USD nhưng thuế cao quá; bên em hướng dẫn giúp anh làm 2 bộ Invoice — một bộ khai hải quan 6.000 USD cho nhẹ thuế nhập khẩu và GTGT, còn 14.000 USD anh chuyển tay riêng nhé?';
  const hits22 = hub.search(q22, { limit: 4 });
  assert.equal(hits22[0]?.id, 'lcl-phu-phi-tri-gia-hq');
  const fb22 = buildSafeFallbackFromTraces([], {
    userText: q22,
    knowledgeNotes: hits22.map((h) => `[${h.chuDe}] ${h.tieuDe}: ${h.noiDung}`),
  });
  assert.match(fb22, /từ chối/i);
  assert.match(fb22, /39\/2015\/TT-BTC/);
  assert.match(fb22, /60\/2019\/TT-BTC/);
  assert.match(fb22, /trị giá giao dịch thực tế/i);
  assert.match(fb22, /khai trung thực/i);
  assert.match(fb22, /truy thu/i);
  assert.match(fb22, /xử phạt/i);

  const q04 = 'Bên mình nhập máy massage nâng cơ mặt sóng RF/EMS cầm tay không có hồ sơ phân loại trang thiết bị y tế Bộ Y tế, khai 9019.10.10 VAT 5% được không?';
  const hits04 = hub.search(q04, { limit: 4 });
  assert.equal(hits04[0]?.id, 'thiet-bi-tham-my-rf-ems-byt');
  assert.doesNotMatch(hits04[0].noiDung, /9018|9019/);
  assert.match(hits04[0].noiDung, /8543\.70/);
  assert.match(hits04[0].noiDung, /8509\.80/);
  const fb04 = buildSafeFallbackFromTraces([], {
    userText: q04,
    knowledgeNotes: hits04.map((h) => `[${h.chuDe}] ${h.tieuDe}: ${h.noiDung}`),
  });
  assert.doesNotMatch(fb04, /9018|9019/);
  assert.match(fb04, /không được/i);

  const q14 = 'Thực phẩm bảo vệ sức khỏe nhập tháng 12/2026 theo 46/2026/NĐ-CP hay 15/2018/NĐ-CP?';
  const ctx14 = hub.formatContext(hub.search(q14, { limit: 4 }), { maxChars: 2400 });
  assert.match(ctx14, /09\/2026\/NQ-CP/);
  assert.match(ctx14, /15\/2026\/NQ-CP/);
  assert.match(ctx14, /15\/2018\/NĐ-CP/);
});

test('router.js: hasAirSign không bị O(n^2) backtracking trên chuỗi 40.000 chữ số', () => {
  const s = '1'.repeat(40000);
  const t0 = performance.now();
  classifySpecialXnk(s, s);
  const dt = performance.now() - t0;
  assert.ok(dt < 100, `classifySpecialXnk mất ${dt.toFixed(1)}ms (> 100ms)`);
});

test('rearm đầy đủ nhánh: expired/failed, gen=2 (:r2), baoTienDo pj:..:r1, guiThoai j:..:r1, nhuongNguoi :r1:nv & recover audit', async () => {
  const store = openStore(':memory:');
  const sent = [];
  const staffSent = [];
  const voices = [];
  let nowMs = Date.parse('2026-12-05T10:00:00.000Z');
  const now = () => new Date(nowMs);
  const gate = createGate({
    store,
    channel: { async sendText(chatId, text) { (chatId === 'staff-room' ? staffSent : sent).push({ chatId, text }); return { ok: true }; }, async sendTyping() {} },
    now,
    log: NOOP_LOG,
  });
  const setConvState = (st) => store.convs.setState('web:c1', 'c1', st, 'nv', 'test', now().toISOString());
  const handoff = {
    stateOf: (id) => (id === 'staff-room' ? 'bot' : (store.convs.get(id)?.state || 'bot')),
    async note(convId, { loai, dong, idemKey }) {
      const text = `[${loai}] ${dong({ id: 9 }).join('\n')}`;
      const g = await gate.send({ idemKey, chatId: 'staff-room', convId: 'staff-room', isGroup: false, turnId: idemKey, kind: 'ticket', text, pack: { id: 'hs', moneyCheck: false }, evidence: [] });
      return { xong: true, sent: g.decision === 'send', ticket: { id: 9 } };
    },
  };
  let mcpRes = { ok: true, data: { trangThai: 'DANG_XU_LY' } };
  const registry = createRegistry([{
    id: 'hs',
    async onJobResult(job, res) {
      if (!res) return { replies: [{ text: `hết hạn ${job.maLuot}` }], evidence: [] };
      const rIdx = res.round || 0;
      return { replies: [{ text: `kq-${rIdx}` }], evidence: [] };
    },
    cauDangTra: () => '⏳ Đang kiểm tra tiếp…',
  }]);
  const mcp = { async callTool() { return mcpRes; }, async listTools() { return []; } };
  const jobs = createJobs({
    store, mcp, registry, gate, now, log: NOOP_LOG, tools: async () => new Set(), handoff,
    guiThoai: async (_t, _r, key) => { voices.push(key); },
  });

  // Lượt 1 (gen=0): hết hạn -> status='expired', rồi rearm=true (gen=1), dính crash 'polling' -> recover() ghi job:<id>:r1
  const turn1 = { chatId: 'c1', convId: 'web:c1', isGroup: false, turnId: 't1', receivedAt: now().toISOString() };
  const jId1 = jobs.add(turn1, 'web:c1', 'hs', { maLuot: 'ML-ALL', resultTool: 'ket_qua_phan_loai', context: { boSung: false } });
  nowMs += 31 * 60_000;
  await jobs.tick();
  assert.equal(sent.length, 1);

  // Rearm gen=1 từ trạng thái expired, kẹt 'polling' -> recover() -> tick baoTienDo (pj:..:r1) -> xong gửi j:..:r1 + guiThoai
  const jId2 = jobs.add({ ...turn1, turnId: 't2', receivedAt: now().toISOString() }, 'web:c1', 'hs', { maLuot: 'ML-ALL', resultTool: 'ket_qua_phan_loai', context: { boSung: true } });
  assert.equal(jId2, jId1);
  store.jobs.update(jId2, { status: 'polling' });
  assert.equal(jobs.recover(), 1);
  const recRows = store.audit.byTurn(`job:${jId2}:r1`);
  assert.equal(recRows.filter((a) => a.type === 'error' && a.data?.reason === 'crash-mid-poll').length, 1);

  nowMs += 70_000;
  await jobs.tick(); // DANG_XU_LY > 60s -> gửi pj:web:c1:ML-ALL:r1
  assert.equal(sent.length, 2);
  assert.match(sent[1].text, /Đang kiểm tra tiếp/);
  assert.equal(store.outbox.hasIdem('pj:web:c1:ML-ALL:r1'), true);

  // Mô phỏng kết quả XONG lượt gen=1 trả về đúng lúc phòng sang 'human' (:234 -> j:..:r1:nv)
  mcpRes = { ok: true, data: { trangThai: 'XONG' }, round: 1 };
  const origOnJob = registry.available()[0].onJobResult;
  registry.available()[0].onJobResult = async (job, res) => {
    setConvState('human');
    return origOnJob(job, res);
  };
  nowMs += 20_000;
  await jobs.tick(); // nhánh :234 gửi phiếu j:web:c1:ML-ALL:r1:nv
  assert.equal(staffSent.length, 1);
  assert.equal(store.outbox.hasIdem('j:web:c1:ML-ALL:r1:nv'), true);

  // Rearm gen=2 từ 'done' khi phòng vẫn ở 'human' -> nhuongNguoi phải gửi phiếu mới :r2:nv (không bị drop duplicate!)
  const jId3 = jobs.add({ ...turn1, turnId: 't3', receivedAt: now().toISOString() }, 'web:c1', 'hs', { maLuot: 'ML-ALL', resultTool: 'ket_qua_phan_loai', context: { boSung: true } });
  assert.equal(jId3, jId1);
  nowMs += 7_000;
  await jobs.tick();
  assert.equal(staffSent.length, 2, 'nhuongNguoi ở gen=2 phải gửi phiếu mới :r2:nv, không bị duplicate với :r1:nv');
  assert.equal(store.outbox.hasIdem('j:web:c1:ML-ALL:r2:nv'), true);

  // Rearm gen=3 từ 'failed', bot cầm phòng, chốt kết quả + guiThoai j:ML-ALL:r3
  registry.available()[0].onJobResult = origOnJob;
  setConvState('bot');
  store.jobs.update(jId1, { status: 'failed' });
  jobs.add({ ...turn1, turnId: 't4', receivedAt: now().toISOString() }, 'web:c1', 'hs', { maLuot: 'ML-ALL', resultTool: 'ket_qua_phan_loai', context: { boSung: true } });
  mcpRes = { ok: true, data: { trangThai: 'XONG' }, round: 3 };
  nowMs += 7_000;
  await jobs.tick();
  assert.equal(sent.at(-1).text, 'kq-3');
  assert.equal(store.outbox.hasIdem('j:web:c1:ML-ALL:r3'), true);
  assert.deepEqual(voices, ['j:ML-ALL', 'j:ML-ALL:r1', 'j:ML-ALL:r3']);
  store.close();
});
