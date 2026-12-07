#!/usr/bin/env node
// scripts/nghiem-thu-cong-that.mjs — Cổng nghiệm thu thực địa 5 ca qua WebChat thật + Cổng OZ thật + Gemini thật (Spec 015).
// Không in khóa bí mật, token hay IP nội bộ. Dừng mã thoát != 0 nếu thiếu cấu hình hoặc trượt bất kỳ ca nào.
import assert from 'node:assert/strict';
import { createWebchatDemoApp } from '../services/webchat-demo/server.js';
import { CAU_DANG_TRA } from '../packs/hs/dang-tra.js';
import { applyHonorific } from '../core/quyen-soul.js';
import { loadDotEnv } from './qa-that.mjs';

const dotEnv = loadDotEnv();
const env = { ...dotEnv, ...process.env };
if (!env.OZ_MCP_TOKEN || !env.GEMINI_API_KEY) {
  console.error('❌ THIẾU CẤU HÌNH: Cần OZ_MCP_TOKEN và GEMINI_API_KEY để chạy Cổng Nghiệm Thu Thực Địa.');
  process.exit(1);
}

const silent = { info() {}, warn() {}, error() {}, log() {} };

const tokens = new Map();
async function getSessionToken(base, visitorId) {
  if (tokens.has(visitorId)) return tokens.get(visitorId);
  const res = await fetch(`${base}/api/webchat/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId }),
  });
  assert.equal(res.status, 200, `POST /api/webchat/session lỗi HTTP ${res.status}`);
  const j = await res.json();
  assert.ok(j.visitorToken, 'Phải cấp visitorToken cho phiên');
  tokens.set(visitorId, j.visitorToken);
  return j.visitorToken;
}

async function sendWeb(base, visitorId, text) {
  const tok = await getSessionToken(base, visitorId);
  const res = await fetch(`${base}/api/webchat/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-visitor-token': tok },
    body: JSON.stringify({ visitorId, userName: 'Nghiệm thu 016', text }),
  });
  assert.equal(res.status, 200, `POST /api/webchat/messages lỗi HTTP ${res.status}`);
}

const PROGRESS_TEXTS = new Set(Object.values(CAU_DANG_TRA).flatMap((c) => [c, applyHonorific(c, 'anh'), applyHonorific(c, 'chị')]));
const isProgressReply = (txt) => PROGRESS_TEXTS.has(String(txt || '').trim()) || /^Dạ để em tra|^Dạ hệ thống tra cứu/.test(String(txt || ''));

async function waitBotReply(app, base, visitorId, prevCount, timeoutMs = 45_000) {
  const tok = await getSessionToken(base, visitorId);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1200));
    await app.engine.drain().catch(() => {});
    const data = await (await fetch(`${base}/api/webchat/messages?visitorId=${visitorId}`, { headers: { 'x-visitor-token': tok } })).json();
    const bots = (data.messages || []).filter((m) => m.speaker === 'bot' && !isProgressReply(m.text));
    if (bots.length > prevCount) return { total: bots.length, latest: bots.at(-1).text, profile: data.profile };
  }
  throw new Error(`Hết ${timeoutMs}ms không nhận được phản hồi bot mới cho ${visitorId}`);
}

const QA_ADMIN_TOKEN = `qa-staff-016-${Date.now()}`;
const app = await createWebchatDemoApp({
  dataDir: ':memory:',
  debounceMs: 100,
  adminToken: QA_ADMIN_TOKEN,
  env,
  log: silent,
});
await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${app.server.address().port}`;
const vidMotor = `vis_nt_motor_${Date.now()}`;
const vidBlend = `vis_nt_blend_${Date.now()}`;
const vidKnowledge = `vis_nt_kb_${Date.now()}`;
const vidStaff = `vis_nt_staff_${Date.now()}`;
let failed = 0;

async function runCase(name, fn) {
  try {
    const out = await fn();
    console.log(`✅ [ĐẠT] ${name}`);
    if (out) console.log(`   ↳ ${out.replace(/\n/g, ' | ').slice(0, 220)}`);
  } catch (err) {
    failed += 1;
    console.error(`❌ [TRƯỢT] ${name}: ${err?.message || err}`);
  }
}

try {
  // Ca 1: Động cơ điện 1 chiều 24V, 2.2W → giữ nhánh 8501.10, 0 rò 8501.31.60, 0 hỏi lại công suất / số pha
  await runCase('Ca 1: Động cơ điện 1 chiều 24V, 2.2W (không rò 8501.31.60 & không hỏi thừa)', async () => {
    await sendWeb(base, vidMotor, 'phân loại hs code động cơ điện 1 chiều 24 v, 2.2w');
    const r = await waitBotReply(app, base, vidMotor, 0, 110_000);
    assert.match(r.latest, /8501\.10/, `Phải giữ phân nhóm 8501.10, nhận: ${r.latest}`);
    assert.doesNotMatch(r.latest, /8501\.31\.60/, `Không được rò mã 8501.31.60, nhận: ${r.latest}`);
    assert.doesNotMatch(r.latest, /Công suất của hàng là gì/i, `Không được hỏi lại công suất khi đã ghi 2.2w`);
    assert.doesNotMatch(r.latest, /Số pha của hàng là gì/i, `Không được hỏi số pha cho động cơ 1 chiều`);
    assert.match(r.latest, /động cơ bước|hướng trục/i, `Phải hỏi kiểu động cơ`);
    assert.doesNotMatch(r.latest, /\{b\}|\{orange\}|\{\/b\}|\{\/orange\}/);
    return r.latest;
  });

  // Ca 2: Trả lời bổ sung cùng phiên → bo_sung_du_kien hoặc nối tiếp mượt, không lộ tag thô
  await runCase('Ca 2: Trả lời bổ sung "động cơ bước dùng cho máy in 3D" cùng phiên', async () => {
    await sendWeb(base, vidMotor, 'động cơ bước dùng cho máy in 3D');
    const r = await waitBotReply(app, base, vidMotor, 1, 110_000);
    assert.ok(!isProgressReply(r.latest), `Không được nhận tin báo tiến độ: ${r.latest}`);
    assert.doesNotMatch(r.latest, /\{b\}|\{orange\}|\{\/b\}|\{\/orange\}/);
    assert.doesNotMatch(r.latest, /8501\.31\.60/, `Không được rò mã 8501.31.60 sau bổ sung: ${r.latest}`);
    assert.match(r.latest, /8501\./, `Phải giữ phân nhóm 8501.xx sau bổ sung: ${r.latest}`);
    return r.latest;
  });

  // Ca 3: Mặt hàng đủ thông số ("máy xay sinh tố gia đình 350W, 220V") → chốt 8 số 8509.40.00 + thuế
  await runCase('Ca 3: Máy xay sinh tố gia đình 350W, 220V → chốt 8509.40.00', async () => {
    await sendWeb(base, vidBlend, 'phân loại hs code máy xay sinh tố gia đình 350W, 220V');
    const r = await waitBotReply(app, base, vidBlend, 0, 110_000);
    assert.match(r.latest, /8509\.40\.00/, `Phải ra mã 8509.40.00, nhận: ${r.latest}`);
    return r.latest;
  });

  // Ca 4: Tri thức C/O mẫu E → không đẩy đi tra HS
  await runCase('Ca 4: Tri thức C/O mẫu E (FTS5 + Lễ tân, không gọi tra HS nhầm)', async () => {
    await sendWeb(base, vidKnowledge, 'C/O mẫu E được hưởng ưu đãi thuế thế nào?');
    const r = await waitBotReply(app, base, vidKnowledge, 0, 25_000);
    assert.doesNotMatch(r.latest, /Mã gợi ý tạm|Mã HS đề xuất/);
    assert.match(r.latest, /C\/O|ACFTA|Form E|0%|Trung Quốc/i);
    return r.latest;
  });

  // Ca 5: Mặc định production đóng /demo-api/* (404), khóa IDOR (403), nhân viên /api/staff trả lời → bot im 100%
  await runCase('Ca 5: Production hardening (/demo-api 404, IDOR 403) + Bàn Lễ Tân → bot im', async () => {
    assert.equal((await fetch(`${base}/demo-api/leads`)).status, 404, '/demo-api/leads phải tắt mặc định');
    await sendWeb(base, vidStaff, 'Xin chào bên mình hỗ trợ nhập hàng không?');
    await waitBotReply(app, base, vidStaff, 0, 25_000);
    assert.equal((await fetch(`${base}/api/webchat/messages?visitorId=${vidStaff}`)).status, 403, 'Đọc thiếu token phải 403');
    const staffRes = await fetch(`${base}/api/staff/convs/${encodeURIComponent(`web:${vidStaff}`)}/reply`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${QA_ADMIN_TOKEN}`,
        'Content-Type': 'application/json',
        'x-staff-id': 'nv-nt',
        'x-staff-name': encodeURIComponent('Lễ tân OZ'),
      },
      body: JSON.stringify({ text: 'Chào anh, em trực tiếp hỗ trợ mình ạ', idemKey: `nt-${Date.now()}` }),
    });
    assert.equal(staffRes.status, 200);
    const staffJson = await staffRes.json();
    assert.equal(staffJson.state, 'human');
    await sendWeb(base, vidStaff, 'Anh cần hỏi báo giá lô hàng tiếp');
    await new Promise((r) => setTimeout(r, 1500));
    const tok = await getSessionToken(base, vidStaff);
    const after = await (await fetch(`${base}/api/webchat/messages?visitorId=${vidStaff}`, { headers: { 'x-visitor-token': tok } })).json();
    assert.equal((after.messages || []).filter((m) => m.speaker === 'bot').length, 1, 'Bot phải im tuyệt đối sau khi nhân viên nhận phòng');
    return `state=${staffJson.state}`;
  });
} finally {
  await app.close();
}

console.log(`\n📊 Kết quả Cổng Nghiệm Thu Thực Địa: ${5 - failed}/5 ca ĐẠT`);
process.exit(failed > 0 ? 1 : 0);
