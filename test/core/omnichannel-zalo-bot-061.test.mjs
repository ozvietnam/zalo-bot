// TDD Spec 061: Hợp nhất kênh Zalo Bot vào bộ não đa kênh omnichannel Bé Quyên.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createOmnichannelApp } from '../../services/omnichannel/server.js';
import { createLlm2 } from '../../packs/hs/llm2.js';
import { openStore } from '../../core/store.js';

const ROOT = join(import.meta.dirname, '..', '..');
const SECRET = 'zalo-webhook-secret-061';
const ADMIN_TOKEN = 'admin-token-061';
const silent = { info() {}, warn() {}, error() {}, log() {} };

function makeZaloFetch(sent) {
  return async (url, init) => {
    const method = String(url).split('/').pop();
    const body = init?.body ? JSON.parse(init.body) : {};
    if (method === 'getMe') {
      return new Response(JSON.stringify({ ok: true, result: { id: 'bot-tuan', display_name: 'Bot - Tuấn', account_name: 'bot_tuan' } }), { status: 200 });
    }
    if (method === 'sendMessage') sent.push(body);
    return new Response(JSON.stringify({ ok: true, result: { message_id: `out_${sent.length}` } }), { status: 200 });
  };
}

function makeWebhookUpdate({ id, chatId, userId = chatId, userName = 'Anh Lâm', chatType = 'PRIVATE', text }) {
  return {
    ok: true,
    result: {
      event_name: 'message.text.received',
      message: {
        message_id: id,
        chat: { id: chatId, chat_type: chatType },
        from: { id: userId, display_name: userName },
        text,
      },
    },
  };
}

const waitFor = async (fn, ms = 2500) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('Timeout chờ bot gửi tin');
};

describe('Spec 061 — Hợp nhất Zalo Bot vào Omnichannel Bé Quyên', () => {
  it('1. Zalo Bot qua /webhook/zalo & /webhook/zalo-bot dùng não Bé Quyên, khóa anh suốt 3 lượt và hiện trên Bàn Lễ Tân', async (t) => {
    const sent = [];
    const llm2Calls = [];
    const duPhong = createLlm2({
      baseUrl: 'https://llm2.example.test/v1',
      apiKey: 'k-061',
      model: 'minimax/MiniMax-M3.1-Flash',
      log: silent,
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(init.body);
        llm2Calls.push(body);
        return new Response(JSON.stringify({
          choices: [{
            message: {
              content: '<think>Kiểm tra câu chào</think>\n' + JSON.stringify({
                intent: 'chat_le_tan',
                reply: 'Dạ em chào anh, để lọc xưởng 1688 uy tín anh ưu tiên shop Đầu trâu hoạt động từ 3 năm và tỷ lệ quay lại 20% trở lên ạ!',
              }),
            },
          }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });

    const app = await createOmnichannelApp({
      dataDir: ':memory:',
      debounceMs: 10,
      adminToken: ADMIN_TOKEN,
      zaloBotToken: 'zb-tok-061',
      zaloWebhookSecret: SECRET,
      zaloFetch: makeZaloFetch(sent),
      duPhong,
      uuTien: 'llm2',
      geminiKey: '',
      mcp: {
        async listTools() { return [{ name: 'phan_loai_hs' }, { name: 'ket_qua_phan_loai' }, { name: 'tra_thue' }, { name: 'tra_thu_tuc_nhap_khau' }]; },
        async callTool(name) {
          if (name === 'phan_loai_hs') {
            return {
              ok: true,
              data: {
                maLuot: 'luot-zalo-061',
                trangThai: 'CAN_DU_KIEN',
                hoi: [{ questionVi: 'Công suất đèn là bao nhiêu W?' }],
                ketQua: { status: 'NEED_FACTS', results: [{ hs: '94054200', reason: 'Đèn LED cầm tay' }] },
              },
            };
          }
          return { ok: true, data: {} };
        },
      },
      log: silent,
    });
    t.after(() => app.close());
    await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${app.server.address().port}`;

    // Lượt 1 (/webhook/zalo): Chào Quyên -> LLM2 bóc <think>, giữ hồn Bé Quyên, khóa 'anh', không gọi nhầm 'anh Quyên'
    const r1 = await fetch(`${base}/webhook/zalo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-api-secret-token': SECRET },
      body: JSON.stringify(makeWebhookUpdate({ id: 'z1', chatId: 'zalo_u1', text: 'Chào Quyên, hướng dẫn anh tìm xưởng 1688 uy tín nhé' })),
    });
    assert.equal(r1.status, 200);
    await waitFor(() => sent.length >= 1);
    assert.doesNotMatch(sent[0].text, /<think>/i);
    assert.doesNotMatch(sent[0].text, /anh Quyên/i);
    assert.match(sent[0].text, /Đầu trâu/);
    assert.match(sent[0].text, /\banh\b/i);
    assert.equal(llm2Calls.length >= 1, true);
    assert.match(llm2Calls[0].messages[0].content, /Bé Quyên/);

    // Bàn Lễ Tân /api/staff/convs nhìn thấy hội thoại Zalo Bot ngay
    const convs = await fetch(`${base}/api/staff/convs`, { headers: { Authorization: `Bearer ${ADMIN_TOKEN}` } }).then((x) => x.json());
    assert.equal(convs.items.some((c) => c.convId === 'zalo_u1'), true);

    // Lượt 2 (/webhook/zalo, KHÔNG lặp chữ anh): báo cước giữ dấu 'gia dụng'
    const c2 = sent.length;
    await fetch(`${base}/webhook/zalo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-api-secret-token': SECRET },
      body: JSON.stringify(makeWebhookUpdate({ id: 'z2', chatId: 'zalo_u1', text: 'Báo cước 25kg hàng gia dụng Quảng Châu về Hà Nội' })),
    });
    await waitFor(() => sent.length > c2);
    assert.match(sent.at(-1).text, /gia dụng/);
    assert.doesNotMatch(sent.at(-1).text, /anh\/chị/i);

    // Lượt 3 (/webhook/zalo-bot, KHÔNG lặp chữ anh): tra HS -> gói hs áp khóa 'anh' ("Cần anh cho biết thêm") và giữ text_styles
    const c3 = sent.length;
    await fetch(`${base}/webhook/zalo-bot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-api-secret-token': SECRET },
      body: JSON.stringify(makeWebhookUpdate({ id: 'z3', chatId: 'zalo_u1', text: 'tra hs code đèn led cầm tay' })),
    });
    await waitFor(() => sent.length > c3 && /9405\.42/.test(sent.at(-1).text));
    const hsMsg = sent.at(-1);
    assert.match(hsMsg.text, /Cần anh cho biết thêm/);
    assert.equal(hsMsg.text.includes('Cần bạn cho biết thêm'), false);
    assert.equal(Array.isArray(hsMsg.text_styles) && hsMsg.text_styles.length > 0, true);
  });

  it('2. Nhóm Zalo tự nạp tên @Bot - Tuấn qua getMe(); im khi không gọi tên và khóa xưng hô riêng khi @tên', async (t) => {
    const sent = [];
    const llmCalls = [];
    const duPhong = createLlm2({
      baseUrl: 'https://llm2.example.test/v1',
      apiKey: 'k-061',
      model: 'minimax/MiniMax-M3.1-Flash',
      log: silent,
      fetchImpl: async (_url, init) => {
        llmCalls.push(JSON.parse(init.body));
        return new Response(JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ intent: 'chat_le_tan', reply: 'Dạ chị yên tâm, dịch vụ ủy thác trọn gói OZ hỗ trợ từ A đến Z ạ!' }) } }],
        }), { status: 200 });
      },
    });

    const app = await createOmnichannelApp({
      dataDir: ':memory:',
      debounceMs: 10,
      zaloBotToken: 'zb-tok-061',
      zaloWebhookSecret: SECRET,
      zaloFetch: makeZaloFetch(sent),
      fetchZaloMe: true,
      duPhong,
      uuTien: 'llm2',
      geminiKey: '',
      log: silent,
    });
    t.after(() => app.close());
    await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${app.server.address().port}`;

    await fetch(`${base}/webhook/zalo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-api-secret-token': SECRET },
      body: JSON.stringify(makeWebhookUpdate({ id: 'g1', chatId: 'grp_01', userId: 'mem_1', userName: 'Chị Lan', chatType: 'GROUP', text: 'chiều nay giao hàng nhé' })),
    });
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(sent.length, 0);
    assert.equal(llmCalls.length, 0);

    await fetch(`${base}/webhook/zalo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-api-secret-token': SECRET },
      body: JSON.stringify(makeWebhookUpdate({ id: 'g2', chatId: 'grp_01', userId: 'mem_1', userName: 'Chị Lan', chatType: 'GROUP', text: '@Bot - Tuấn tư vấn ủy thác giúp chị' })),
    });
    await waitFor(() => sent.length >= 1);
    assert.match(sent[0].text, /^@Chị Lan\n/);
    assert.match(sent[0].text, /chị/i);
  });

  it('3. Kế thừa dữ liệu bot.db sẵn có trên volume /app/data khi chuyển sang omnichannel', async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'oz-omni-061-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const oldStore = openStore(join(dir, 'bot.db'));
    oldStore.sessions.set('legacy_z1', { xungHoKhach: 'anh' }, '2026-12-07T10:00:00.000Z');
    oldStore.close();

    const app = await createOmnichannelApp({ dataDir: dir, zaloBotToken: 'zb-tok-061', zaloFetch: makeZaloFetch([]), log: silent });
    t.after(() => app.close());
    const kept = app.store.sessions.get('legacy_z1', 86_400_000, '2026-12-07T10:05:00.000Z');
    assert.equal(kept?.xungHoKhach, 'anh');
  });

  it('4. Dockerfile khởi chạy omnichannel, giữ ffmpeg, giữ server.js & trần dòng Điều I/VI/IX', () => {
    const df = readFileSync(join(ROOT, 'Dockerfile'), 'utf8');
    assert.match(df, /apk\s+add[^\n]*\bffmpeg\b/);
    assert.match(df, /services\/omnichannel\/server\.js/);

    const countLines = (rel) => {
      const s = readFileSync(join(ROOT, rel), 'utf8');
      return s.split('\n').length - (s.endsWith('\n') ? 1 : 0);
    };
    assert.ok(countLines('services/omnichannel/server.js') <= 295, 'omnichannel/server.js vượt 295 dòng');
    assert.ok(countLines('server.js') <= 125, 'server.js vượt 125 dòng');
    assert.ok(countLines('core/receptionist-brain.js') <= 258, 'receptionist-brain.js vượt 258 dòng');
  });

  it('5. processZaloTurn (ZALO_MODE=polling) nhận payload getUpdates thô, bỏ nhóm không gọi tên & khóa xưng hô', async (t) => {
    const sent = [];
    const llmCalls = [];
    const duPhong = createLlm2({
      baseUrl: 'https://llm2.example.test/v1',
      apiKey: 'k-061',
      model: 'minimax/MiniMax-M3.1-Flash',
      log: silent,
      fetchImpl: async (_url, init) => {
        llmCalls.push(JSON.parse(init.body));
        return new Response(JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ intent: 'chat_le_tan', reply: 'Dạ em chào anh, bên em sẵn sàng báo giá cước và tìm xưởng ạ!' }) } }],
        }), { status: 200 });
      },
    });
    const app = await createOmnichannelApp({
      dataDir: ':memory:',
      zaloBotToken: 'zb-tok-061',
      zaloFetch: makeZaloFetch(sent),
      fetchZaloMe: true,
      duPhong,
      uuTien: 'llm2',
      geminiKey: '',
      log: silent,
    });
    t.after(() => app.close());

    const rInvalid = await app.processZaloTurn({});
    assert.equal(rInvalid.skipped, 'invalid-update');

    const rawGroupSkip = makeWebhookUpdate({ id: 'pg1', chatId: 'grp_p1', userId: 'mem_p1', userName: 'Anh Hải', chatType: 'GROUP', text: 'nói chuyện phiếm không gọi bot' }).result;
    const rSkip = await app.processZaloTurn(rawGroupSkip);
    assert.equal(rSkip.skipped, 'group-unmentioned');
    assert.equal(llmCalls.length, 0);

    const rawGroupHit = makeWebhookUpdate({ id: 'pg2', chatId: 'grp_p1', userId: 'mem_p1', userName: 'Anh Hải', chatType: 'GROUP', text: '@Bot - Tuấn hướng dẫn anh tìm xưởng' }).result;
    await app.processZaloTurn(rawGroupHit);
    await waitFor(() => sent.length >= 1);
    assert.match(sent[0].text, /^@Anh Hải\n/);
    assert.match(sent[0].text, /anh/i);
  });
});
