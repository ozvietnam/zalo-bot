// Kiểm thử Eval 32/32 kịch bản CSKH bốn nấc qua đúng lõi thật (openStore + createGate + createHandoff + createEngine).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openStore } from '../../../core/store.js';
import { createGate } from '../../../core/gate.js';
import { createHandoff } from '../../../core/handoff.js';
import { createRegistry } from '../../../core/registry.js';
import { createEngine } from '../../../core/engine.js';
import { fakeChannel, fakeClock, fakeMcp } from '../../../test/helpers/fakes.mjs';
import hsPack from '../../hs/index.js';
import { createCskhPack } from '../index.js';

const FIXTURE = join(import.meta.dirname, '..', 'fixtures', 'cskh-bon-nac.jsonl');
const START = '2026-12-03T03:00:00.000Z';
const silent = { info() {}, warn() {}, error() {}, log() {} };

function loadScenarios() {
  return readFileSync(FIXTURE, 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.trim().startsWith('//'))
    .map((l) => JSON.parse(l));
}

async function runCskhScenario(sc) {
  const store = openStore(':memory:');
  const clock = fakeClock(START);
  const channel = fakeChannel();
  const leads = [];
  const erpLeadClient = {
    async createDraftOrder(payload) {
      leads.push(payload);
      return { ok: true, id: `lead-${leads.length}`, duplicate: false };
    },
  };
  const mcp = fakeMcp({
    bao_cuoc_van_chuyen: (args) => {
      if (args.weightKg === 20 && args.route === 'Quảng Châu - Hà Nội') {
        return { ok: true, unitPriceVnd: 25650, totalVnd: 513000, route: args.route };
      }
      return { ok: false, error: 'fallback-table' };
    },
  });
  const config = { staffChatId: 'staff-chat', staffUsers: new Set(['staff1']), hotline: '0972 433 318' };
  const gate = createGate({
    store,
    channel,
    now: clock.now,
    onTicket: (convId, reason) => handoff.open(convId, reason).catch(() => {}),
    log: () => {},
  });
  const handoff = createHandoff({ store, gate, config, now: clock.now, log: () => {} });
  const cskhPack = createCskhPack({ enabled: true, erpLeadClient, vietQrConfig: { bankId: '970422', accountNo: 'OZPAY' } });
  const engine = createEngine({
    config,
    store,
    channel,
    mcp,
    registry: createRegistry([cskhPack, hsPack]),
    gate,
    handoff,
    now: clock.now,
    log: silent,
  });

  try {
    let seq = 0;
    let moneyGateResult = null;
    for (const step of sc.steps) {
      if (step.step === 'in') {
        const u = step.update ?? {};
        await engine.process({
          updateKey: u.id ?? `${sc.id}-${++seq}`,
          event: u.photoUrl ? 'message.image.received' : 'message.text.received',
          chatId: u.chatId ?? 'c1',
          userId: u.userId ?? 'u1',
          userName: u.userName ?? 'Khách hàng',
          chatType: u.chatType ?? 'PRIVATE',
          text: u.text ?? null,
          photoUrl: u.photoUrl ?? null,
          caption: u.caption ?? null,
          channel: u.channel ?? 'zalo',
        });
        await engine.drain();
      } else if (step.step === 'advance') {
        clock.advance(step.by);
        await engine.drain();
      } else if (step.step === 'moneyGuard') {
        moneyGateResult = await gate.send({
          idemKey: `${sc.id}:mg:${++seq}`,
          chatId: 'c1',
          convId: 'c1',
          turnId: `${sc.id}-mg`,
          kind: 'reply',
          text: step.text,
          inReplyToAt: clock.now().toISOString(),
          pack: { id: 'cskh', moneyCheck: true },
          evidence: step.evidence,
        });
      }
    }

    const sentTexts = channel.sent.filter((m) => m.chatId === 'c1').map((m) => m.text);
    const joined = sentTexts.join('\n---\n');
    const exp = sc.expect ?? {};

    if (exp.count != null) {
      assert.equal(sentTexts.length, exp.count, `${sc.id}: kỳ vọng ${exp.count} tin, thực tế ${sentTexts.length}`);
    }
    if (exp.match) {
      assert.match(joined, new RegExp(exp.match, 'is'), `${sc.id}: không thấy /${exp.match}/ trong ${joined}`);
    }
    if (exp.notMatch) {
      assert.doesNotMatch(joined, new RegExp(exp.notMatch, 'is'), `${sc.id}: chứa chuỗi cấm /${exp.notMatch}/`);
    }
    if (exp.labels) {
      const cust = store.customers.get('c1');
      const have = new Set((cust?.labels ?? []).map((l) => l.nhan));
      for (const lbl of exp.labels) {
        assert.ok(have.has(lbl), `${sc.id}: thiếu nhãn ${lbl} (đang có: ${[...have].join(', ')})`);
      }
    }
    if (exp.interestMatch) {
      const cust = store.customers.get('c1');
      const mons = (cust?.interests ?? []).map((i) => i.mon).join(' | ');
      assert.match(mons, new RegExp(exp.interestMatch, 'i'), `${sc.id}: thiếu interest khớp /${exp.interestMatch}/`);
    }
    if (exp.handoffReason) {
      const outAudits = store.audit.byChat('c1', 50).filter((a) => a.type === 'outbound');
      const reasons = outAudits.flatMap((a) => (a.data?.results ?? []).map((r) => r.handoff).filter(Boolean));
      assert.ok(reasons.includes(exp.handoffReason), `${sc.id}: thiếu handoff ${exp.handoffReason} (có: ${reasons.join(', ')})`);
    }
    if (exp.draftLeadCount != null) {
      assert.equal(leads.length, exp.draftLeadCount, `${sc.id}: kỳ vọng ${exp.draftLeadCount} đơn nháp, có ${leads.length}`);
    }
    if (exp.rejectReason) {
      assert.equal(moneyGateResult?.decision, 'reject', `${sc.id}: cửa phải reject`);
      assert.equal(moneyGateResult?.reason, exp.rejectReason, `${sc.id}: sai lý do reject`);
    }
    const msgs = store.messages.recent('c1', 100);
    assert.equal(msgs.filter((m) => m.speaker === 'bot').length, sentTexts.length, `${sc.id}: lệch sổ messages bot (SC-008)`);
  } finally {
    store.close();
  }
}

test('T1204 Eval: Chạy đủ 32/32 kịch bản hội thoại E01–E32 đạt 100%', async (t) => {
  const scenarios = loadScenarios();
  assert.equal(scenarios.length, 32, `Phải có đúng 32 kịch bản E01–E32 (đang có ${scenarios.length})`);
  const ids = scenarios.map((s) => s.id);
  for (let i = 1; i <= 32; i++) {
    assert.equal(ids[i - 1], `E${String(i).padStart(2, '0')}`, `Thiếu hoặc sai thứ tự kịch bản thứ ${i}`);
  }
  for (const sc of scenarios) {
    await t.test(`${sc.id}: ${sc.name}`, async () => {
      await runCskhScenario(sc);
    });
  }
});
