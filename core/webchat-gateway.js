// core/webchat-gateway.js — Đầu nối HTTP/SSE đa phiên cho Chatbot Website (T1209, Spec 012).
// Tuân thủ Điều I (mọi tin ra qua core/gate.js + notifyDeliver), Điều VI (< 300 dòng, 0 dependency ngoài), Điều IX (che SĐT & bí mật).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { redact } from './redact.js';
import { cheSdt } from './sdt.js';
import { classifyImagePurpose } from './media-minio.js';

const VISITOR_RE = /^[A-Za-z0-9_-]{6,80}$/;
const MEDIA_NAME_RE = /^([a-f0-9]{24})\.(png|jpg|webp|gif)$/;
const DATA_URL_RE = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i;
const MIME_BY_EXT = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const EXT_BY_MIME = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

const MEDIA_URL_PART_RE = /((?:https?:\/\/[^\s]+)?\/api\/webchat\/media\/[a-f0-9]{24}\.(?:png|jpg|webp|gif))/g;
const MEDIA_URL_EXACT_RE = /^(?:https?:\/\/[^\s]+)?\/api\/webchat\/media\/[a-f0-9]{24}\.(?:png|jpg|webp|gif)$/;
const formatTextOnce = (s, fmt) => (fmt ? fmt(String(s ?? '')) : String(s ?? ''));
const maskOut = (s, fmt = null) => formatTextOnce(s, fmt)
  .split(MEDIA_URL_PART_RE)
  .map((part) => (MEDIA_URL_EXACT_RE.test(part) ? part : cheSdt(redact(part))))
  .join('');

function corsHeaders(allowedOrigins, reqOrigin) {
  const origin = allowedOrigins === '*' ? '*' : (reqOrigin && String(allowedOrigins).split(',').map((x) => x.trim()).includes(reqOrigin) ? reqOrigin : '');
  const h = { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, x-webchat-secret' };
  if (origin) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function sendJson(res, code, body, extraHeaders = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
  res.end(JSON.stringify(body));
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    let tooBig = false;
    let doneFlag = false;
    const done = (v) => { if (!doneFlag) { doneFlag = true; resolve(v); } };
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) { tooBig = true; chunks.length = 0; return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooBig) return done({ status: 413, error: 'payload-too-large' });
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

/** Khởi tạo đầu nối HTTP/SSE cho Widget Chatbot Website. */
export function createWebchatGateway({
  webChatChannel,
  engine,
  store,
  handoff,
  debouncer,
  identityStitch = null,
  memorySummary = null,
  mediaDir = null,
  runTask = (_k, fn) => fn(),
  allowedOrigins = '*',
  maxPerMin = 30,
  maxBodyBytes = 2_500_000,
  beforeEngine = null,
  formatText = null,
  onTurnDone = null,
  now = () => new Date(),
  log = console,
} = {}) {
  if (mediaDir) mkdirSync(mediaDir, { recursive: true });
  const streams = new Map();
  const rateHits = new Map();
  let msgSeq = 0;

  function emitSse(chatId, eventName, data) {
    const set = streams.get(chatId);
    if (!set || set.size === 0) return;
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of set) {
      if (res.writableEnded || res.destroyed) { set.delete(res); continue; }
      try { res.write(frame); } catch { set.delete(res); }
    }
  }

  function notifyState(chatId) {
    if (!chatId) return;
    emitSse(chatId, 'state', { chatId, state: handoff?.stateOf?.(chatId) ?? 'bot' });
  }

  function notifyDeliver(entry, speakerOverride = null) {
    if (!entry?.chatId) return;
    const state = handoff?.stateOf?.(entry.chatId) ?? 'bot';
    emitSse(entry.chatId, 'message', {
      id: `live-${entry.seq ?? ++msgSeq}`,
      chatId: entry.chatId,
      speaker: speakerOverride || (state === 'human' ? 'nhan-vien' : 'bot'),
      text: maskOut(entry.text, formatText),
      at: entry.at || now().toISOString(),
    });
    emitSse(entry.chatId, 'state', { chatId: entry.chatId, state });
  }

  function closeStreams() {
    for (const set of streams.values()) {
      for (const res of set) { try { res.end(); } catch {} }
    }
    streams.clear();
  }

  function isRateLimited(key) {
    const t = now().getTime();
    const list = (rateHits.get(key) || []).filter((ts) => t - ts < 60_000);
    list.push(t);
    rateHits.set(key, list);
    if (rateHits.size > 2000) {
      for (const [k, arr] of rateHits) if (!arr.some((ts) => t - ts < 60_000)) rateHits.delete(k);
    }
    return list.length > maxPerMin;
  }

  function saveInlinePhoto(dataUrl, baseOrigin) {
    const m = DATA_URL_RE.exec(String(dataUrl || ''));
    if (!m || !mediaDir) return null;
    const mime = m[1].toLowerCase();
    const ext = EXT_BY_MIME[mime] || 'png';
    const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
    if (buf.length === 0 || buf.length > 2_000_000) return { error: 'photo-too-large' };
    const sha1 = createHash('sha1').update(buf).digest('hex').slice(0, 24);
    const fileName = `${sha1}.${ext}`;
    const fullPath = join(mediaDir, fileName);
    if (!existsSync(fullPath)) writeFileSync(fullPath, buf);
    return { photoUrl: `${baseOrigin}/api/webchat/media/${fileName}`, fileName };
  }

  async function processMerged(chatId, merged) {
    try {
      const imgCls = merged.photoUrl ? classifyImagePurpose({ caption: merged.caption || merged.text || '' }) : null;
      if (typeof beforeEngine === 'function') await beforeEngine(chatId, merged);
      await engine.process(merged);
      if (memorySummary && identityStitch) {
        const msgs = store.messages.recent(chatId, 40);
        if (memorySummary.shouldSummarize(msgs)) {
          const cur = identityStitch.getProfileByConv(chatId);
          const summary = memorySummary.buildEpisodicSummary(msgs, cur?.summary || '');
          if (summary) identityStitch.updateSummary(chatId, summary);
        }
      }
      if (imgCls?.requiresImmediateHandoff) {
        await handoff?.open?.(chatId, imgCls.handoffReason).catch(() => {});
      }
      const nextState = handoff?.stateOf?.(chatId) ?? 'bot';
      emitSse(chatId, 'state', { chatId, state: nextState });
      if (typeof onTurnDone === 'function') await onTurnDone({ chatId, merged, state: nextState });
    } catch (e) {
      log.error?.('[webchat-gateway] lỗi xử lý lượt:', redact(e?.message));
    }
  }

  function handleGetMessages(res, url, cors) {
    const visitorId = (url.searchParams.get('visitorId') || '').trim();
    if (!VISITOR_RE.test(visitorId)) return sendJson(res, 400, { ok: false, error: 'invalid-visitor-id' }, cors);
    const chatId = `web:${visitorId}`;
    const messages = store.messages.recent(chatId, 40).map((m) => ({
      id: m.id,
      speaker: m.speaker,
      text: maskOut(m.text, formatText),
      at: m.at,
    }));
    const profile = identityStitch?.getProfileByConv?.(chatId) ?? null;
    return sendJson(res, 200, { ok: true, visitorId, chatId, state: handoff?.stateOf?.(chatId) ?? 'bot', profile, messages }, cors);
  }

  function handleStream(req, res, url, cors) {
    const visitorId = (url.searchParams.get('visitorId') || '').trim();
    if (!VISITOR_RE.test(visitorId)) return sendJson(res, 400, { ok: false, error: 'invalid-visitor-id' }, cors);
    const chatId = `web:${visitorId}`;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      ...cors,
    });
    res.flushHeaders?.();
    let set = streams.get(chatId);
    if (!set) { set = new Set(); streams.set(chatId, set); }
    set.add(res);
    const state = handoff?.stateOf?.(chatId) ?? 'bot';
    res.write(`event: state\ndata: ${JSON.stringify({ chatId, state })}\n\n`);
    const cleanup = () => { set.delete(res); if (set.size === 0) streams.delete(chatId); };
    req.on('close', cleanup);
    res.on('close', cleanup);
  }

  async function handlePostMessage(req, res, cors) {
    const parsed = await readJsonBody(req, maxBodyBytes);
    if (parsed.error) return sendJson(res, parsed.status, { ok: false, error: parsed.error }, cors);
    const b = parsed.data;
    const visitorId = typeof b.visitorId === 'string' ? b.visitorId.trim() : '';
    if (!VISITOR_RE.test(visitorId)) return sendJson(res, 400, { ok: false, error: 'invalid-visitor-id' }, cors);
    if (isRateLimited(visitorId)) return sendJson(res, 429, { ok: false, error: 'rate-limited' }, cors);

    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '127.0.0.1').split(',')[0].trim();
    let resolvedPhotoUrl = typeof b.photoUrl === 'string' && b.photoUrl.trim() ? b.photoUrl.trim() : null;
    if (b.photoDataUrl) {
      const saved = saveInlinePhoto(b.photoDataUrl, `${proto}://${host}`);
      if (!saved || saved.error) return sendJson(res, 400, { ok: false, error: saved?.error || 'invalid-photo' }, cors);
      resolvedPhotoUrl = saved.photoUrl;
    }

    const text = typeof b.text === 'string' ? b.text.trim().slice(0, 4000) : '';
    const caption = typeof b.caption === 'string' ? b.caption.trim().slice(0, 1000) : (resolvedPhotoUrl && text ? text : '');
    const userName = typeof b.userName === 'string' ? b.userName.trim().slice(0, 80) : null;
    const chatId = `web:${visitorId}`;
    const imageInfo = resolvedPhotoUrl ? classifyImagePurpose({ caption: caption || text }) : null;

    if (identityStitch) {
      try {
        identityStitch.observeTurn({
          convId: chatId,
          channel: 'web-chat',
          displayName: userName,
          text: `${text} ${caption}`.trim(),
          labels: imageInfo?.labels ?? [],
        });
      } catch (e) { log.warn?.('[webchat-gateway] observeTurn:', redact(e?.message)); }
    }

    const update = webChatChannel.parse({
      visitorId,
      userName,
      text: text || null,
      caption: caption || null,
      photoUrl: resolvedPhotoUrl,
      pageUrl: typeof b.pageUrl === 'string' ? b.pageUrl.slice(0, 500) : null,
      messageId: b.messageId || `wc_${Date.now()}_${++msgSeq}`,
    });
    if (!update) return sendJson(res, 400, { ok: false, error: 'empty-message' }, cors);

    sendJson(res, 200, { ok: true, accepted: true, chatId, imageCategory: imageInfo?.category ?? null, photoUrl: resolvedPhotoUrl }, cors);
    const flushFn = (merged) => runTask(chatId, () => processMerged(chatId, merged));
    if (debouncer?.push) debouncer.push(chatId, update, flushFn);
    else Promise.resolve().then(() => flushFn(update));
  }

  function handleMedia(res, pathName, cors) {
    if (!mediaDir) return sendJson(res, 404, { ok: false, error: 'not-found' }, cors);
    const name = pathName.slice('/api/webchat/media/'.length);
    const m = MEDIA_NAME_RE.exec(name);
    if (!m) return sendJson(res, 404, { ok: false, error: 'not-found' }, cors);
    const full = join(mediaDir, name);
    if (!existsSync(full)) return sendJson(res, 404, { ok: false, error: 'not-found' }, cors);
    res.writeHead(200, {
      'Content-Type': MIME_BY_EXT[m[2]],
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      ...cors,
    });
    res.end(readFileSync(full));
  }

  function handler(req, res) {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathName = url.pathname;
    if (!pathName.startsWith('/api/webchat/')) return false;
    const cors = corsHeaders(allowedOrigins, req.headers.origin);
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return true; }
    if (req.method === 'GET' && pathName === '/api/webchat/messages') { handleGetMessages(res, url, cors); return true; }
    if (req.method === 'GET' && pathName === '/api/webchat/stream') { handleStream(req, res, url, cors); return true; }
    if (req.method === 'POST' && pathName === '/api/webchat/messages') { void handlePostMessage(req, res, cors); return true; }
    if (req.method === 'GET' && pathName.startsWith('/api/webchat/media/')) { handleMedia(res, pathName, cors); return true; }
    sendJson(res, 404, { ok: false, error: 'not-found' }, cors);
    return true;
  }

  return { handler, notifyDeliver, notifyState, closeStreams };
}
