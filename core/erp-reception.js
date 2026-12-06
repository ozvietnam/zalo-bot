// Đầu nối API REST + SSE cho phân hệ Bàn Lễ Tân Đa Kênh trên erp-xnk (T1208, Spec 012).
// Tuân thủ Điều I (gửi duy nhất qua core/gate.js), Điều VI (< 260 dòng, 0 dependency ngoài), Điều IX (che SĐT & bí mật).
import { timingSafeEqual } from 'node:crypto';
import { redact } from './redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from './sdt.js';

const ACTIONS = new Set(['claim', 'release', 'block']);
const json = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
const clampInt = (v, fallback, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.max(min, Math.min(max, Math.floor(n))) : fallback;
};
const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const decodeConvId = (raw) => { try { const v = decodeURIComponent(raw); return v.trim() ? v : null; } catch { return null; } };

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

function getHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const target = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === target) return typeof headers[k] === 'string' ? headers[k] : '';
  }
  return '';
}

function inferChannel(chatId, convId) {
  const id = String(chatId || convId || '');
  if (id.startsWith('web:')) return 'web-chat';
  if (id.startsWith('fb:') || id.startsWith('messenger:')) return 'messenger';
  if (id.startsWith('oa:') || id.startsWith('zalo-oa:')) return 'zalo-oa';
  if (id.startsWith('zalo_personal:')) return 'zalo_personal';
  if (id.startsWith('fb_personal:')) return 'fb_personal';
  return 'zalo-bot';
}

const maskRaw = (s, companyPhones) => cheSdt(redact(String(s ?? '')), { allowPhones: companyPhones });
const maskText = (s, companyPhones) => maskRaw(s, companyPhones).replace(/\s+/g, ' ').trim();
const maskPhone = (p) => { const m = p ? cheSdt(String(p)) : null; return m && m !== String(p) ? m : (p ? '***' : null); };

const formatTicket = (t) => (!t ? null : {
  id: t.id, convId: t.conv_id, chatId: t.chat_id, reason: t.reason, status: t.status,
  claimedBy: t.claimed_by ?? null, openedAt: t.opened_at ?? null,
  claimedAt: t.claimed_at ?? null, closedAt: t.closed_at ?? null,
});

const formatCustomer = (c, companyPhones) => (!c ? null : {
  convId: c.conv_id, chatId: c.chat_id ?? null,
  displayName: c.display_name ? (maskText(c.display_name, companyPhones) || null) : null,
  hasPhone: Boolean(c.phone), maskedPhone: c.phone ? maskPhone(c.phone) : null,
  labels: c.labels ?? [], interests: c.interests ?? [],
  firstSeenAt: c.first_seen_at ?? null, lastSeenAt: c.last_seen_at ?? null,
  turns: c.turns ?? 0, note: c.note == null ? null : maskRaw(c.note, companyPhones),
});

function readJsonBody(req, maxBodyBytes) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBodyBytes) { tooLarge = true; chunks.length = 0; return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooLarge) return done({ status: 413, error: 'payload-too-large' });
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return done({ status: 400, error: 'invalid-json' });
      try {
        const data = JSON.parse(raw);
        done(!data || typeof data !== 'object' || Array.isArray(data) ? { status: 400, error: 'invalid-body' } : { data });
      } catch { done({ status: 400, error: 'invalid-json' }); }
    });
    req.on('error', () => done({ status: 400, error: 'invalid-body' }));
  });
}

export function createErpReceptionHandler({ adminToken = '', store, handoff, gate, identityStitch = null, attributionStore = null, companyPhones = DEFAULT_COMPANY_PHONES, maxBodyBytes = 64_000, now = () => new Date(), log = console } = {}) {
  const token = typeof adminToken === 'string' ? adminToken : '';
  const sseClients = new Set();

  function publishEvent(event) {
    const frame = `data: ${JSON.stringify(event)}\n\n`;
    for (const client of sseClients) {
      if (client.writableEnded || client.destroyed) { sseClients.delete(client); continue; }
      try { client.write(frame); } catch { sseClients.delete(client); }
    }
  }

  function closeStreams() {
    for (const client of sseClients) { try { client.end(); } catch {} }
    sseClients.clear();
  }

  function listConvs(res, query) {
    const stateFilter = (query.get('state') || 'all').trim().toLowerCase();
    const channelFilter = (query.get('channel') || '').trim();
    const qLower = (query.get('q') || '').trim().toLowerCase();
    const limit = clampInt(query.get('limit'), 50, 1, 200);
    const rows = typeof store?.listConvs === 'function' ? store.listConvs(200) : [];
    const matched = [];
    for (const row of rows) {
      const convId = row.conv_id;
      const chatId = row.chat_id ?? convId;
      const state = handoff.stateOf(convId);
      const channel = inferChannel(chatId, convId);
      if (stateFilter && stateFilter !== 'all' && state !== stateFilter) continue;
      if (channelFilter && channelFilter !== 'all' && channel !== channelFilter) continue;
      const cust = store.customers.get(convId);
      const identity = identityStitch?.getProfileByConv?.(convId) ?? null;
      const rawPhone = cust?.phone ?? identityStitch?.getRawPhoneForLead?.(convId) ?? null;
      const maskedPhone = identity?.maskedPhone ?? (cust?.phone ? maskPhone(cust.phone) : null);
      const rawName = cust?.display_name ?? row.display_name ?? identity?.displayName ?? null;
      const displayName = rawName ? (maskText(rawName, companyPhones) || null) : null;
      if (qLower && ![rawName, displayName, convId, rawPhone, maskedPhone].some((v) => v && String(v).toLowerCase().includes(qLower))) continue;
      const lastMsg = store.messages.recent(convId, 1)[0] ?? null;
      const attr = attributionStore?.getByConv?.(convId) ?? null;
      matched.push({
        convId, chatId, userId: row.user_id ?? null, channel, state, displayName,
        hasPhone: Boolean(rawPhone || identity?.hasPhone), maskedPhone,
        labels: cust?.labels ?? identity?.labels ?? [],
        interests: cust?.interests ?? identity?.interests ?? [],
        ticket: formatTicket(store.tickets.openFor(convId)),
        lastMessagePreview: lastMsg?.text != null ? maskText(lastMsg.text, companyPhones).slice(0, 160) : null,
        lastMessageAt: lastMsg?.at ?? row.last_inbound_at ?? row.state_at ?? null,
        lastMessageSpeaker: lastMsg?.speaker ?? null,
        lastInboundAt: row.last_inbound_at ?? null, stateAt: row.state_at ?? null,
        personId: identity?.personId ?? null,
        ...(attr ? { attribution: { nguonFirstTouch: attr.nguonFirstTouch, nguonLastTouch: attr.nguonLastTouch, referralNote: attr.referralNote ?? null } } : {}),
      });
    }
    return json(res, 200, { ok: true, items: matched.slice(0, limit), total: matched.length });
  }

  function getMessages(res, convId, query) {
    const limit = clampInt(query.get('limit'), 50, 1, 200);
    const messages = store.messages.recent(convId, limit).map((m) => ({
      id: m.id, convId: m.conv_id, chatId: m.chat_id, turnId: m.turn_id ?? null,
      speaker: m.speaker, speakerId: m.speaker_id ?? null,
      text: m.text == null ? null : maskRaw(m.text, companyPhones), outboxId: m.outbox_id ?? null, at: m.at,
    }));
    const attr = attributionStore?.getByConv?.(convId) ?? null;
    return json(res, 200, {
      ok: true, convId, state: handoff.stateOf(convId),
      ticket: formatTicket(store.tickets.openFor(convId)),
      customer: formatCustomer(store.customers.get(convId), companyPhones),
      identity: identityStitch?.getProfileByConv?.(convId) ?? null,
      ...(attr ? { attribution: attr } : {}),
      messages,
    });
  }

  async function updateState(req, res, convId, staffId, staffName) {
    const body = await readJsonBody(req, maxBodyBytes);
    if (body.error) return json(res, body.status, { ok: false, error: body.error });
    const action = typeof body.data.action === 'string' ? body.data.action.trim() : '';
    if (!ACTIONS.has(action)) return json(res, 400, { ok: false, error: 'invalid-action' });
    const reason = typeof body.data.reason === 'string' ? body.data.reason.trim() : '';
    const atIso = now().toISOString();
    const ticket = store.tickets.openFor(convId);
    let result;
    if (action === 'claim') {
      result = handoff.toHuman(convId, staffId, reason || 'erp-claim');
      if (ticket && ticket.status === 'open') store.tickets.update(ticket.id, { status: 'claimed', claimed_by: staffId, claimed_at: atIso });
    } else if (action === 'release') {
      result = handoff.toBot(convId, staffId);
      if (ticket && (ticket.status === 'open' || ticket.status === 'claimed')) store.tickets.update(ticket.id, { status: 'closed', closed_at: atIso });
    } else {
      result = handoff.block(convId, staffId, reason || 'erp-block');
    }
    publishEvent({ type: 'state-change', convId, state: result.to, by: staffId, ...(staffName ? { byName: staffName } : {}), at: atIso });
    return json(res, 200, { ok: true, convId, state: result.to });
  }

  async function sendReply(req, res, convId, staffId, staffName) {
    const body = await readJsonBody(req, maxBodyBytes);
    if (body.error) return json(res, body.status, { ok: false, error: body.error });
    const text = typeof body.data.text === 'string' ? body.data.text.trim() : '';
    const idemKey = typeof body.data.idemKey === 'string' ? body.data.idemKey.trim() : '';
    if (!text || !idemKey) return json(res, 400, { ok: false, error: !text ? 'missing-text' : 'missing-idem-key' });
    const chatId = store.convs.get(convId)?.chat_id ?? convId;
    const out = await gate.send({ idemKey: `s:erp:${idemKey}`, chatId, convId, kind: 'staff_relay', staffId, text });
    if (out?.decision === 'send' || out?.decision === 'duplicate-idem' || out?.reason === 'duplicate-idem') {
      if (handoff.stateOf(convId) !== 'human') handoff.toHuman(convId, staffId, 'erp-reply', { chatId });
      else handoff.touch(convId, staffId, { chatId });
      publishEvent({
        type: 'staff-reply', convId, chatId, by: staffId, ...(staffName ? { byName: staffName } : {}),
        outboxId: out?.outboxId ?? out?.id ?? null, text: maskText(text, companyPhones), at: now().toISOString(),
      });
    }
    return json(res, 200, {
      ok: true, decision: out?.decision ?? null, ...(out?.reason ? { reason: out.reason } : {}),
      outboxId: out?.outboxId ?? out?.id ?? null, state: handoff.stateOf(convId),
    });
  }

  function openStream(req, res) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.flushHeaders?.();
    res.write(': connected\n\n');
    sseClients.add(res);
    const cleanup = () => sseClients.delete(res);
    req.on('close', cleanup);
    res.on('close', cleanup);
  }

  const handler = (req, res) => {
    Promise.resolve().then(async () => {
      if (!token) return json(res, 503, { ok: false, error: 'reception-not-configured' });
      const auth = getHeader(req.headers, 'authorization');
      if (!safeEqual(/^Bearer /i.test(auth) ? auth.slice(7) : '', token)) return json(res, 401, { ok: false, error: 'unauthorized' });

      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const path = url.pathname;
      if (req.method === 'GET' && path === '/api/staff/convs') return listConvs(res, url.searchParams);
      if (req.method === 'GET' && path === '/api/staff/stream') return openStream(req, res);

      const mMsg = /^\/api\/staff\/convs\/([^/]+)\/messages$/.exec(path);
      if (req.method === 'GET' && mMsg) {
        const convId = decodeConvId(mMsg[1]);
        return convId ? getMessages(res, convId, url.searchParams) : json(res, 400, { ok: false, error: 'invalid-conv-id' });
      }
      const mWrite = /^\/api\/staff\/convs\/([^/]+)\/(state|reply)$/.exec(path);
      if (req.method === 'POST' && mWrite) {
        const staffId = getHeader(req.headers, 'x-staff-id').trim();
        if (!staffId) return json(res, 400, { ok: false, error: 'missing-staff-id' });
        const convId = decodeConvId(mWrite[1]);
        if (!convId) return json(res, 400, { ok: false, error: 'invalid-conv-id' });
        const staffName = maskText(safeDecode(getHeader(req.headers, 'x-staff-name')), companyPhones);
        return mWrite[2] === 'state' ? updateState(req, res, convId, staffId, staffName) : sendReply(req, res, convId, staffId, staffName);
      }
      return json(res, 404, { ok: false, error: 'not-found' });
    }).catch((e) => {
      log.error?.('[erp-reception] lỗi không lường được:', redact(e?.message));
      if (!res.headersSent) json(res, 500, { ok: false, error: 'internal-error' });
      else try { res.end(); } catch {}
    });
  };

  handler.publishEvent = publishEvent;
  handler.closeStreams = closeStreams;
  return handler;
}
