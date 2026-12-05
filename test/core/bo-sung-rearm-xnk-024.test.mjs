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

test('oz-tri-thuc-co-so: giữ 21 thẻ <180 dòng, ưu tiên XNK-22 #1 và giữ đủ từ khóa XNK-04/14/22 ở fallback', () => {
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
  const ctx04 = hub.formatContext(hits04, { maxChars: 2400 });
  assert.doesNotMatch(ctx04, /9018|9019/);
  assert.match(ctx04, /8543\.70/);
  assert.match(ctx04, /8509\.80/);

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
