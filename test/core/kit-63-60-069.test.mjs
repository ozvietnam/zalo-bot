// Kiểm thử TDD (Đỏ-trước) cho Spec 069: Kit #63 (ai-live-v2 <8s, streamer, prewarm, chatGraph) & Kit #60 (lọc rác vi mô, IANA DST).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAiLiveBridge } from '../../core/ai-live-bridge.js';
import { compressLiveSpeech, createNeuralAiLiveHandlers } from '../../core/ai-live-v2-helper.js';
import { prewarmSpeculativeFreeTools } from '../../core/quyen-parallel-tools.js';
import { createQuyenAgentLoop } from '../../core/quyen-agent-loop.js';
import { createLongTermMemory } from '../../core/long-term-memory.js';
import { isQuietHours, isWithinIanaQuietHours } from '../../core/time.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';
import {
  extractSpeculativeTargets,
  selectLiveToolBudget,
  createSafeSentenceStreamer,
  filterMicroConversationNoise,
} from '../../core/live-lifecycle-kit.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const NOOP_LOG = { info() {}, warn() {}, error() {} };
const jsonRes = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Spec 069: Kit #63 & Kit #60 integration', () => {
  it('1. selectLiveToolBudget & ai-live-v2-helper: mở khóa chatGraph khi có geminiKey cho tra HS đơn & nâng trần 4->6 khi có pháp lý', async () => {
    const simple = selectLiveToolBudget('Mã HS 84137090 thuế sao?', { hopDong: 'ai-live-v2', intent: 'hs_lookup', chatGraphEnabled: true });
    assert.equal(simple.maxToolsPerTurn, 4);
    assert.equal(simple.useChatGraph, true);

    const legal = selectLiveToolBudget('Thông tư 12/2019/TT-BCT còn hiệu lực không hay KTCL theo 46/2026/NĐ-CP?', { hopDong: 'ai-live-v2', intent: 'hs_agent', chatGraphEnabled: true });
    assert.equal(legal.maxToolsPerTurn, 6);
    assert.equal(legal.useChatGraph, false);
    assert.ok(legal.stickyToolNames.includes('tra_hieu_luc_van_ban'));
    assert.ok(legal.stickyToolNames.includes('hoi_phap_luat'));

    // Kiểm tra handler thật không còn bị chặn bởi !geminiKey && !opts?.duPhong ở tra HS đơn
    const capturedCounts = [];
    let loopCalled = 0;
    const receptionBrain = createReceptionistBrain({
      apiKey: 'fake-key',
      fetchImpl: async () => jsonRes({ candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify({ intent: 'hs_lookup', reply: 'Đang tra' }) }] } }] }),
    });
    const fakeAgentLoop = {
      async run(arg) {
        loopCalled++;
        capturedCounts.push(arg.maxToolsPerTurn);
        return { ok: true, replyText: 'Dạ theo 12/2019/TT-BCT áp dụng bình thường ạ.', toolCalls: [{ name: 'tra_hieu_luc_van_ban' }], evidence: ['12/2019/TT-BCT'] };
      },
    };
    const handlers = createNeuralAiLiveHandlers({
      store: { sessions: { get: () => ({}), set() {} } },
      receptionBrain,
      agentLoop: fakeAgentLoop,
      mcp: {
        async listTools() { return [{ name: 'tim_ma_hs' }, { name: 'tra_thue' }, { name: 'tra_thu_tuc_nhap_khau' }, { name: 'tra_hieu_luc_van_ban' }, { name: 'hoi_phap_luat' }, { name: 'tra_chu_giai' }]; },
        async callTool(name) {
          if (name === 'tra_thue') return { ok: true, hsCode: '84137090', taxNkPreferential: 0, taxVat: 8 };
          return { ok: true, giayPhep: ['Không thuộc danh mục giấy phép đặc biệt'] };
        },
      },
      opts: { chatGraphEnabled: true },
      env: {},
      companyPhones: new Set(['0972433318']),
      now: () => new Date('2026-12-09T03:00:00.000Z'),
      geminiKey: 'real-gem-key-present',
    });

    // Câu pháp lý -> phải nâng lên maxToolsPerTurn = 6 và gọi agentLoop
    await handlers.onAsk({ hopDong: 'ai-live-v2', kenh: 'live', cauHoi: 'Thông tư 12/2019/TT-BCT hiệu lực sao em?', phienKey: 'p-legal-6' });
    assert.equal(loopCalled, 1);
    assert.equal(capturedCounts[0], 6, 'Câu pháp lý ai-live-v2 phải được mở trần 6 khe công cụ');

    // Câu hỏi HS chung đơn giản không nêu 8 số -> không còn bị chặn ở ai-live-v2-helper:141, sẽ định tuyến chatGraph (0 gọi agentLoop)
    await handlers.onAsk({ hopDong: 'ai-live-v2', kenh: 'live', cauHoi: 'Van điện từ 24V đồng mã HS và thuế bao nhiêu em?', phienKey: 'p-graph-unlock' });
    assert.equal(loopCalled, 1, 'Tra HS đơn khi bật OZ_CHAT_GRAPH_ENABLED phải đi qua chatGraph kể cả khi có geminiKey');
  });

  it('2. prewarmSpeculativeFreeTools: đón đầu song song HS + số hiệu văn bản quy phạm tại t=0 với timeout <= 4500ms', async () => {
    const t = extractSpeculativeTargets('Kiểm tra mã 8413.70.90 và hiệu lực 12/2019/TT-BCT cùng KTCL nhé');
    assert.deepEqual(t.hsCodes, ['84137090']);
    assert.deepEqual(t.docNumbers, ['12/2019/TT-BCT']);
    assert.ok(t.targets.some((x) => x.name === 'tra_hieu_luc_van_ban' && x.args.soHieu === '12/2019/TT-BCT'));
    assert.ok(t.targets.some((x) => x.name === 'hoi_phap_luat'));

    const calls = [];
    const cache = new Map();
    const inflight = new Map();
    const mcp = {
      async callTool(name, args) {
        calls.push({ name, args });
        if (name === 'hoi_phap_luat') {
          await new Promise((r) => setTimeout(r, 120));
        }
        return { ok: true, name, args };
      },
    };
    const decls = ['tra_thue', 'tra_thu_tuc_nhap_khau', 'tra_hieu_luc_van_ban', 'hoi_phap_luat'].map((name) => ({ name }));
    await prewarmSpeculativeFreeTools({
      enabled: true, mcp, declarations: decls,
      userText: 'Mã 84137090 và Thông tư 12/2019/TT-BCT còn hiệu lực không?',
      normText: 'ma 84137090 va thong tu 12/2019/tt-bct con hieu luc khong?',
      effTenant: 'oz-vn', locale: 'vi-VN', dateKey: '2026-12-09',
      cache, inflight, timeoutMs: 40,
      invokeMcp: async (m, n, a) => ({ ok: true, cleaned: await m.callTool(n, a) }),
    });
    assert.ok(calls.some((c) => c.name === 'tra_hieu_luc_van_ban' && c.args.soHieu === '12/2019/TT-BCT'));
    assert.equal(inflight.size, 0, 'inflight phải dọn sạch kể cả khi bị timeout');

    // Khi createQuyenAgentLoop nhận maxToolsPerTurn = 6 cho câu pháp lý -> giữ tra_hieu_luc_van_ban
    const loop = createQuyenAgentLoop({ apiKey: 'k', fetchImpl: async () => ({ ok: true, async json() { return { candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ 12/2019/TT-BCT còn hiệu lực.' }] } }] }; } }) });
    const r = await loop.run({
      tenantId: 'oz-vn', text: '12/2019/TT-BCT còn hiệu lực không?', maxToolsPerTurn: 6,
      tools: [{ name: 'tim_ma_hs' }, { name: 'tra_thue' }, { name: 'tra_thu_tuc_nhap_khau' }, { name: 'tra_hieu_luc_van_ban' }, { name: 'hoi_phap_luat' }],
      knowledgeNotes: ['12/2019/TT-BCT còn hiệu lực'],
    });
    assert.equal(r.status, 'answered');
  });

  it('3. createSafeSentenceStreamer & createAiLiveBridge: tách câu tiếng Việt, chặn leak chia 2 chunk & giữ mệnh đề hiệu lực', async (t) => {
    const fakeSecret = ['Bearer ', 'secret', 'TokenXYZ123456'].join('');
    const streamer = createSafeSentenceStreamer({ holdbackChars: 24, turnId: 'st-1' });
    const c1 = streamer.push('Dạ mã 8413.70.90 ở Tp.HCM áp dụng NĐ-CP bình thường ạ. Câu tiếp theo đang kiểm tra. ');
    assert.ok(c1.some((f) => /8413\.70\.90.*Tp\.HCM.*ạ\.$/.test(f.text)), 'Phải bảo vệ dấu chấm HS/Tp.HCM nhưng tách đúng sau ạ.');

    // Chẻ đôi secret qua 2 chunk -> phải chặn không cho lọt ở chunk đầu
    const leakStreamer = createSafeSentenceStreamer({ holdbackChars: 24, turnId: 'st-2' });
    const d1 = leakStreamer.push(`Thông tin xong rồi ạ. Mã truy cập là ${fakeSecret.slice(0, 12)}`);
    assert.equal(d1.some((x) => x.text.includes('Bearer')), false);
    leakStreamer.push(`${fakeSecret.slice(12)} đây ạ.`);
    const { finalFrame } = leakStreamer.flush();
    assert.equal(finalFrame.leakedBlocked, true);
    assert.doesNotMatch(finalFrame.vanBanHienThi, /secretTokenXYZ/);

    // Bảo toàn mệnh đề "đã hết hiệu lực" ngay cả khi đoạn mở đầu vượt 45 chữ
    const longLead = `${Array.from({ length: 42 }, (_, i) => `từ${i}`).join(' ')}. Nghị định 113/2017/NĐ-CP đã hết hiệu lực và thay bằng 26/2026/NĐ-CP ạ.`;
    const compressed = compressLiveSpeech(longLead, { maxWords: 45 });
    assert.ok(compressed.split(/\s+/).length <= 45);
    assert.match(compressed, /đã hết hiệu lực/);

    // Bridge hỗ trợ phát delta/progress tùy chọn qua emitDelta và giữ 2 dòng khi không dùng
    const bridge = createAiLiveBridge({
      apiKey: 'k-bridge',
      log: NOOP_LOG,
      onAsk: async ({ emitProgress, emitDelta }) => {
        emitProgress?.({ message: 'Đang tra Cổng OZ', toolNames: ['tra_thue'] });
        emitDelta?.({ seq: 0, text: 'Dạ xong rồi ạ.', speechText: 'Dạ xong rồi ạ.' });
        return { vanBanHienThi: 'Dạ xong rồi ạ.', loai: 'hs_lookup' };
      },
    });
    const srv = http.createServer((req, res) => { if (!bridge.handler(req, res)) { res.writeHead(404); res.end(); } });
    t.after(() => new Promise((r) => srv.close(r)));
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const res = await fetch(`http://127.0.0.1:${srv.address().port}/api/brain/ai-live-v2`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer k-bridge' },
      body: JSON.stringify({ hopDong: 'ai-live-v2', kenh: 'live', cauHoi: 'Alo', phienKey: 'p-delta' }),
    });
    const lines = (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(lines.map((x) => x.phase), ['reflex', 'progress', 'delta', 'final']);
  });

  it('4. filterMicroConversationNoise & core/long-term-memory.js: gọt rác vi mô nhưng giữ từ XNK ngắn & báo phòng HUMAN', async () => {
    const res = filterMicroConversationNoise([
      { cuocId: 'c1', text: 'alo' },
      { cuocId: 'c1', text: '[nhãn dán]' },
      { cuocId: 'c1', text: '👍' },
      { cuocId: 'c1', text: 'ok cảm ơn shop' },
      { cuocId: 'c1', isCommentMarker: true, text: 'Bạn đang phản hồi bình luận của khách' },
      { cuocId: 'c1', triageLane: 'SPAM_DO_GIA', text: 'nổ hũ uy tín' },
      { cuocId: 'c1', text: 'van bi' },
      { cuocId: 'c1', text: 'đá' },
      { cuocId: 'c1', text: '24V' },
      { cuocId: 'c1', text: '8481.80.99' },
    ]);
    assert.equal(res.dropped.length, 6);
    assert.deepEqual(res.kept.map((x) => x.text), ['van bi', 'đá', '24V', '8481.80.99']);

    const synced = [];
    const ltm = createLongTermMemory({ dbPath: ':memory:', now: () => new Date('2026-12-09T03:00:00.000Z') });
    const store = {
      sessions: { get: () => ({}) },
      customers: { get: () => null },
      messages: { recent: () => [{ speaker: 'khach', text: '👍' }] },
    };
    const khachApi = {
      bat: true,
      async capNhatLuot(p) { synced.push(p); return { ok: true }; },
    };
    // Rác thuần khi đang ở phòng bot -> bỏ qua lưu LTM & đồng bộ oz-khach-api
    await ltm.finishTurn({ chatId: 'z:noise', merged: { channel: 'zalo-bot', text: 'ok' }, state: 'bot', store, khachApi });
    assert.equal(ltm.recall('z:noise'), null);
    assert.equal(synced.length, 0);

    // Nhưng khi nhân viên thật tiếp quản (isEcho=true / state='human') -> VẪN phải báo sang oz-khach-api để đồng bộ khóa phòng!
    await ltm.finishTurn({ chatId: 'fb:staff1', merged: { channel: 'messenger', text: 'ok', isEcho: true }, state: 'human', store, khachApi });
    assert.equal(synced.length, 1);
    assert.equal(synced[0].trangThaiPhong, 'HUMAN');
  });

  it('5. isWithinIanaQuietHours & isQuietHours: xử lý chuẩn múi giờ DST', () => {
    // 2026-06-15T06:30:00Z = 23:30 PDT (America/Los_Angeles mùa hè UTC-7) -> TRONG giờ yên [23, 7)
    assert.equal(isWithinIanaQuietHours('2026-06-15T06:30:00Z', 'America/Los_Angeles'), true);
    // 2026-01-15T06:30:00Z = 22:30 PST (America/Los_Angeles mùa đông UTC-8) -> NGOÀI giờ yên [23, 7)
    assert.equal(isWithinIanaQuietHours('2026-01-15T06:30:00Z', 'America/Los_Angeles'), false);
    // Tương thích ngược isQuietHours với tham số timeZone tùy chọn
    assert.equal(isQuietHours('2026-12-09T16:30:00Z'), true); // 23:30 Asia/Ho_Chi_Minh
    assert.equal(isQuietHours('2026-06-15T06:30:00Z', 23, 7, 'America/Los_Angeles'), true);
  });

  it('6. Giữ nguyên mọi trần dòng & không chứa IP mạng nội bộ', () => {
    const lanIpRe = new RegExp(String.raw`${['192', '168'].join('\\.')}\.`);
    const caps = [
      ['core/live-lifecycle-kit.js', 240],
      ['core/ai-live-v2-helper.js', 195],
      ['core/ai-live-bridge.js', 255],
      ['core/quyen-parallel-tools.js', 120],
      ['core/quyen-agent-loop.js', 268],
      ['core/quyen-tool-policy.js', 229],
      ['core/long-term-memory.js', 259],
      ['core/time.js', 80],
    ];
    for (const [rel, max] of caps) {
      const s = readFileSync(join(ROOT, rel), 'utf8');
      const n = (s.match(/\n/g) || []).length;
      assert.ok(n <= max, `${rel} dài ${n} dòng > trần ${max}`);
      assert.equal(lanIpRe.test(s), false, `${rel} không được chứa IP nội bộ literal`);
    }
  });
});
