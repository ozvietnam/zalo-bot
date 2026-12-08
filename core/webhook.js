// core/webhook.js — handler HTTP: /health + nhận POST webhook Zalo (tách khỏi server.js, T018).
// Tệp này KHÔNG gửi tin ra khách (Hiến pháp Điều I): chỉ nhận HTTP, bền hoá vào inbox rồi giao engine.
// Thứ tự BẮT BUỘC (Điều VII "sai thì dừng", plan.md "Luồng một lượt"):
//   verifyWebhook → parse → inbox.insertIgnore (pending) → 200 (hoặc 503 nếu db lỗi) → runTask(convId, engine.process).
// Ack trước khi ghi là mất tin: Zalo đã nhận 200 nên không gửi lại, mà tiến trình có thể chết ở khe hở đó.
// `health` là hàm trả payload /health (bất đồng bộ: có mốc chặn khi hỏi Cổng OZ/Zalo);
// `metrics` là hàm trả số liệu vận hành (đồng bộ). Cả hai do server.js nối từ core/ops.js.
import { existsSync, createReadStream, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { convIdOf } from './conv.js';
import { isGroup, hasMention, stripMention } from './mention.js';
import { redact } from './redact.js';
import { canReadMetrics } from './webchat-security.js'; import { createKhachOutboxWebhookHandler } from './khach-api-adapter.js';

const MAX_BODY = 1_000_000;   // 1 MB tính theo BYTE (không theo ký tự: 1 ký tự tiếng Việt là 2-3 byte)
const LANDING_PATH = join(import.meta.dirname, '..', 'public', 'webchat', 'landing.html');
const FALLBACK_HTML = '<!doctype html><html lang="vi"><meta charset="utf-8"><title>OZ Việt Nam</title><body><h1>Lễ tân OZ Việt Nam</h1></body></html>';

const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

export function runZaloTurn({ u, config, engine, beforeEngine = null, onTurnDone = null, runTask = (_k, fn) => fn(), log = console } = {}) {
  const grp = isGroup(u), key = convIdOf({ chatId: u.chatId, userId: u.userId, isGroup: grp, channel: u.channel }), names = config?.botNames || [];
  return Promise.resolve().then(() => runTask(key, async () => {
    if (typeof beforeEngine === 'function' && !(grp && names.length > 0 && !/^\s*\//.test(String(u.text || '')) && !hasMention(u.text, names) && !hasMention(u.caption, names))) {
      const cleanU = grp && names.length > 0 && typeof u.text === 'string' ? { ...u, text: stripMention(u.text, names) } : u;
      try { await beforeEngine(key, cleanU); } catch (e) { log.warn?.('[webhook] beforeEngine:', redact(e?.message)); }
    }
    const x = await engine.process(u);
    if (typeof onTurnDone === 'function' && x?.skipped !== 'group-unmentioned') try { await onTurnDone({ chatId: key, merged: u }); } catch (e) { log.warn?.('[webhook] onTurnDone:', redact(e?.message)); }
    return x;
  }));
}

/**
 * @param {object} o
 * @param {()=>Promise<object>} o.health  BẮT BUỘC — trả payload /health (bất đồng bộ).
 *   Thiếu hàm hoặc hàm ném lỗi → 500 `{ok:false}` + `log.error` (không lộ lỗi gốc ra ngoài).
 * @param {(sinceIso?:string)=>object} [o.metrics]  payload /metrics; mặc định null → GET /metrics trả 404.
 *   `sinceIso` là chuỗi ISO (chuẩn hoá từ `?since=`); bỏ trống → không truyền tham số (mặc định = lúc khởi động).
 * @param {(key:string, fn:()=>Promise<any>)=>Promise<any>} [o.runTask]  mặc định chạy thẳng;
 *   `server.js` truyền `runTask: (key, fn) => queue.run(key, fn)` (T019 — hàng đợi tuần tự theo convId).
 */
export function createWebhookHandler({ config, channel, channels, engine, store, health, metrics = null, now = () => new Date(), runTask = (key, fn) => fn(), debug = false, log = console, khachOutboxSecret = null, khachApi = null, identityStitch = null, attributionStore = null, longTermMemory = null, onErase = null, beforeEngine = null, onTurnDone = null } = {}) {
  // Lỗi không lường được ở BẤT KỲ đâu trong handler: log rồi 500. Không để lọt ra ngoài thành
  // uncaughtException — một request hỏng là đủ giết bot. Request đã trả phản hồi thì chỉ log
  // (ghi header lần hai sẽ ném tiếp).
  const loi500 = (res, e) => {
    log.error('[webhook] lỗi không lường được:', redact(e?.message));
    if (!res.headersSent) json(res, 500, { ok: false });
    else try { res.end(); } catch { /* socket đã đứt: không còn gì làm được */ }
  };

  const channelMap = new Map(channels instanceof Map ? channels.entries() : (channels && typeof channels === 'object' ? Object.entries(channels) : []));
  if (channel) channelMap.set(channel.name || 'zalo-bot', channel);

  function resolveChannel(path) {
    if (path === '/webhook/messenger' && channelMap.has('messenger')) return { name: 'messenger', channel: channelMap.get('messenger') };
    if (path === '/webhook/zalo-oa' && channelMap.has('zalo-oa')) return { name: 'zalo-oa', channel: channelMap.get('zalo-oa') };
    if ((path === '/webhook/zalo-bot' || path === '/webhook/zalo') && channelMap.has('zalo-bot')) return { name: 'zalo-bot', channel: channelMap.get('zalo-bot') };
    if (path === config?.webhookPath) {
      if (channel) return { name: channel.name || 'zalo-bot', channel };
      if (channelMap.has('zalo-bot')) return { name: 'zalo-bot', channel: channelMap.get('zalo-bot') };
      const first = channelMap.entries().next().value;
      if (first) return { name: first[0], channel: first[1] };
    }
    return null;
  }

  const webchatOrigin = String(config?.webchatPublicUrl || 'https://letan-web.uythacnhapkhau.com').trim().replace(/\/+$/, '');
  const landingHtml = (existsSync(LANDING_PATH) ? readFileSync(LANDING_PATH, 'utf8') : FALLBACK_HTML).replaceAll('{{WEBCHAT_ORIGIN}}', webchatOrigin); const khachOutbox = createKhachOutboxWebhookHandler({ outboxSecret: khachOutboxSecret ?? config?.khachOutboxSecret ?? process.env.OZ_KHACH_OUTBOX_SECRET ?? '', store, identityStitch, attributionStore, longTermMemory, khachApi, onErase, now, log });

  return (req, res) => {
    try {
      const duongDan = req.url.split('?')[0];
      const wantsHtml = /text\/html/i.test(String(req.headers?.accept || ''));
      if (req.method === 'GET' && (duongDan === '/webchat' || duongDan === '/chat' || (duongDan === '/' && wantsHtml))) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        res.end(landingHtml); return;
      }
      if (req.method === 'GET' && (duongDan === '/' || duongDan === '/health')) {
        return Promise.resolve().then(() => health())
          .then((h) => json(res, h?.ok === false ? 503 : 200, duongDan === '/' ? { ok: h?.ok !== false, mode: h?.mode || config?.mode || 'webhook' } : h))
          .catch((e) => loi500(res, e));
      }
      if (req.method === 'GET' && duongDan === '/metrics') {
        if (!metrics) return json(res, 404, { ok: false });
        if (!canReadMetrics(req, config?.metricsToken)) return json(res, 401, { ok: false, error: 'unauthorized' });
        // `?since=<ISO>`: lọc số liệu từ mốc đó. Sai định dạng là lỗi THAM SỐ của người gọi → 400, không phải 500.
        const raw = (new URLSearchParams(req.url.split('?')[1] ?? '').get('since') ?? '').trim();
        const t = raw ? Date.parse(raw) : null;
        if (raw && Number.isNaN(t)) { log.warn?.('[webhook] /metrics: tham số "since" sai định dạng ISO — bỏ qua'); return json(res, 400, { ok: false }); }
        return Promise.resolve().then(() => (t != null ? metrics(new Date(t).toISOString()) : metrics()))
          .then((m) => json(res, 200, m)).catch((e) => loi500(res, e));
      }
      if (req.method === 'GET' && duongDan.startsWith('/am-thanh/')) {
        const m = duongDan.match(/^\/am-thanh\/([a-f0-9]{32,64})\.aac$/i);
        if (!m) return json(res, 404, { ok: false });
        const hash = m[1].toLowerCase();
        const amThanhDir = join(config?.dataDir || './data', 'am-thanh');
        const filePath = join(amThanhDir, `${hash}.aac`);
        if (!existsSync(filePath)) return json(res, 404, { ok: false });
        res.writeHead(200, { 'Content-Type': 'audio/aac' });
        createReadStream(filePath).pipe(res);
        return;
      }
      if (khachOutbox(req, res)) return;

      const target = resolveChannel(duongDan);
      const targetChannel = target?.channel;

      // GET challenge (Meta Webhook)
      if (req.method === 'GET' && targetChannel && typeof targetChannel.verifyChallenge === 'function') {
        const c = targetChannel.verifyChallenge(req);
        if (c?.ok) {
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end(String(c.challenge ?? ''));
          return;
        }
        return json(res, 403, { ok: false });
      }

      if (config.mode !== 'webhook' || req.method !== 'POST' || !targetChannel) return json(res, 404, { ok: false });

      // Gom các gói thành mảng Buffer rồi decode MỘT LẦN ở 'end': `body += c` ép từng gói sang
      // chuỗi riêng, nên ký tự nhiều byte (tiếng Việt) bị cắt ở ranh giới gói TCP thành U+FFFD —
      // hỏng cả inbox.raw đã bền hoá. Giới hạn đếm theo byte (c.length) mới đúng nghĩa "1 MB".
      const phan = [];
      let soByte = 0;
      req.on('data', (c) => { phan.push(c); soByte += c.length; if (soByte > MAX_BODY) req.destroy(); });
      req.on('end', () => {
        try {
          const rawBuf = Buffer.concat(phan);
          req.rawBody = rawBuf;
          const body = rawBuf.toString('utf8');
          req.body = body;

          if (!targetChannel.verifyWebhook(req)) return json(res, 403, { ok: false });

          let payload;
          try { payload = JSON.parse(body || '{}'); } catch { return json(res, 400, { ok: false }); }
          if (debug) log.log('[debug] webhook:', body.slice(0, 800));

          let updates = [];
          if (typeof targetChannel.parseAll === 'function') {
            try { updates = targetChannel.parseAll(payload); } catch { updates = []; }
          } else if (typeof targetChannel.parse === 'function') {
            try {
              const u = targetChannel.parse(payload);
              if (u) updates = [u];
            } catch { updates = []; }
          }
          if (!Array.isArray(updates)) updates = [];
          for (const u of updates) {
            if (u && !u.channel) u.channel = targetChannel.name || target.name;
          }

          const valid = updates.filter((u) => u && u.chatId);
          // Update bot không hiểu được (hay thiếu chatId — cột chat_id là NOT NULL): ack 200 và thôi.
          // Gửi lại cũng vẫn không hiểu, nên 503 chỉ làm Zalo thử mãi.
          // Nhưng phải để lại dấu vết: Zalo đổi định dạng payload mà bot ack mọi thứ rồi im lặng
          // thì không ai biết. Chỉ in các khoá cấp cao, KHÔNG in body (có nội dung tin khách, Điều IX).
          if (valid.length === 0) {
            const khoa = payload && typeof payload === 'object' ? Object.keys(payload).slice(0, 10).join(',') : typeof payload;
            log.warn?.('[webhook] update không parse được / thiếu chatId, đã ack 200 và bỏ qua; khoá cấp cao:',
              redact(khoa).slice(0, 120));
            return json(res, 200, { ok: true });
          }

          const moiList = [];
          for (const u of valid) {
            let moi;
            try {
              moi = store.inbox.insertIgnore({
                update_key: u.updateKey, chat_id: u.chatId, user_id: u.userId ?? null,
                raw: JSON.stringify(u.raw ?? payload), received_at: now().toISOString(),
              });
            } catch (e) {
              log.error('[webhook] không ghi được inbox:', redact(e?.message));
              return json(res, 503, { ok: false });   // chưa bền hoá thì KHÔNG ack: để gửi lại
            }
            if (moi) moiList.push(u);
          }
          json(res, 200, { ok: true });   // đã bền hoá (pending) mới ack

          for (const u of moiList) {
            runZaloTurn({ u, config, engine, beforeEngine, onTurnDone, runTask, log })
              .then((x) => { if (debug || x?.skipped) log.log('[bot] kết quả:', JSON.stringify(x)); })
              .catch((e) => log.error('[webhook]', redact(e?.message)));
          }
        } catch (e) { loi500(res, e); }
      });
    } catch (e) { loi500(res, e); }
  };
}
