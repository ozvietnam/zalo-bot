// Hiến pháp: token, khoá không bao giờ xuất hiện trong log. Lỗi công cụ cước (Spec 013) phải qua redact().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runFreightQuote } from '../neural-hook.js';

const BI_MAT = 'Bearer abcDEF123456789xyzTOKENgiaLAP';

function ctxGhiLog(extra = {}) {
  const logs = [];
  const log = { error: (...a) => logs.push(a.join(' ')), warn: (...a) => logs.push(a.join(' ')) };
  return { logs, ctx: { log, ...extra } };
}

test('lỗi gọi công cụ cước MCP: log không lộ token', async () => {
  const { logs, ctx } = ctxGhiLog({
    tools: new Set(['bao_cuoc_van_chuyen']),
    mcp: { callTool: async () => { throw new Error(`401 với ${BI_MAT}`); } },
  });
  const r = await runFreightQuote({}, ctx, { weightKg: 10 }, 'bao_cuoc_van_chuyen', null);
  assert.equal(r.kind, 'kg');
  assert.equal(logs.length, 1);
  assert.ok(!logs[0].includes('abcDEF123456789xyzTOKENgiaLAP'), logs[0]);
});

test('lỗi freightAdapter: log không lộ token', async () => {
  const { logs, ctx } = ctxGhiLog();
  const adapter = { quote: async () => { throw new Error(`hỏng ${BI_MAT}`); } };
  await runFreightQuote({}, ctx, { weightKg: 10 }, 'bao_cuoc_van_chuyen', adapter);
  assert.equal(logs.length, 1);
  assert.ok(!logs[0].includes('abcDEF123456789xyzTOKENgiaLAP'), logs[0]);
});
