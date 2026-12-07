// core/webchat-gateway.js — Đầu nối HTTP/SSE đa phiên cho Chatbot Website (T1209, Spec 012).
// Tuân thủ Điều I (mọi tin ra qua core/gate.js + notifyDeliver), Điều VI (< 300 dòng, 0 dependency ngoài), Điều IX (che SĐT & bí mật).
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { redact } from './redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from './sdt.js';
import { classifyImagePurpose } from './media-minio.js';
import { docAttributionAnToan } from './attribution-store.js';
import {
  DEFAULT_WEBCHAT_ORIGINS, buildVisitorCookie, corsHeaders, createRateLimiter, extractVisitorToken,
  readJsonBody, resolveClientIp, resolveSafeMediaBaseOrigin, saveInlinePhoto, sendJson,
  signVisitorToken, validateExternalMediaUrl, verifyVisitorToken,
} from './webchat-security.js';

const VISITOR_RE = /^[A-Za-z0-9_-]{6,80}$/;
const MEDIA_NAME_RE = /^([a-f0-9]{24})\.(png|jpg|webp|gif)$/;
const LOCAL_MEDIA_PATH_RE = /^\/api\/webchat\/media\/[a-f0-9]{24}\.(?:png|jpg|webp|gif)$/;
const MIME_BY_EXT = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

const MEDIA_URL_CORE = '(?:https?:\\/\\/[A-Za-z0-9.-]+(?::\\d{1,5})?)?\\/api\\/webchat\\/media\\/[a-f0-9]{24}\\.(?:png|jpg|webp|gif)';
const MEDIA_URL_PART_RE = new RegExp(`((?<=^|\\s)${MEDIA_URL_CORE}(?=$|\\s))`, 'g');
const MEDIA_URL_EXACT_RE = new RegExp(`^${MEDIA_URL_CORE}$`);
const formatTextOnce = (s, fmt, cid) => (fmt ? fmt(String(s ?? ''), cid) : String(s ?? ''));
const maskOut = (s, fmt = null, allowPhones = new Set(), cid = null) => formatTextOnce(s, fmt, cid)
  .split(MEDIA_URL_PART_RE)
  .map((part) => (MEDIA_URL_EXACT_RE.test(part) ? part : cheSdt(redact(part), { allowPhones })))
  .join('');

export function createWebchatGateway({
  webChatChannel, engine, store, handoff, debouncer,
  identityStitch = null, memorySummary = null, attributionStore = null, onAttribution = null,
  mediaDir = null, runTask = (_k, fn) => fn(), allowedOrigins = DEFAULT_WEBCHAT_ORIGINS,
  sessionSecret = 'oz-wc-dev-secret', requireVisitorToken = true, exposeProfile = false,
  companyPhones = DEFAULT_COMPANY_PHONES, maxPerMin = 30, maxIpPerMin = Math.max(maxPerMin * 2, 60),
  maxBodyBytes = 2_500_000, publicBaseUrl = '', beforeEngine = null, formatText = null,
  onTurnDone = null, now = () => new Date(), log = console,
} = {}) {
  if (mediaDir) mkdirSync(mediaDir, { recursive: true });
  const streams = new Map();
  const isRateLimited = createRateLimiter(now);
  const claimedVisitors = new Set();
  let msgSeq = 0;

  function trackAttr(chatId, visitorId, raw) {
    const attr = docAttributionAnToan(raw);
    if (!attr) return null;
    try { attributionStore?.recordTouch?.({ convId: chatId, visitorId, channel: 'web-chat', attribution: attr }); } catch {}
    try { Promise.resolve(onAttribution?.({ convId: chatId, visitorId, channel: 'web-chat', attribution: attr })).catch(() => {}); } catch {}
    return attr;
  }

  const isClaimed = (visitorId, chatId) => claimedVisitors.has(visitorId)
    || store.messages.recent(chatId, 1).length > 0
    || Boolean(identityStitch?.getProfileByConv?.(chatId));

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
    const speaker = speakerOverride || (state === 'human' ? 'nhan-vien' : 'bot');
    emitSse(entry.chatId, 'message', {
      id: `live-${entry.seq ?? ++msgSeq}`,
      chatId: entry.chatId,
      speaker,
      text: maskOut(entry.text, speaker === 'bot' ? formatText : null, companyPhones, entry.chatId),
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

  async function handleSession(req, res, url, cors) {
    if (isRateLimited(`ip:${resolveClientIp(req)}`, maxIpPerMin)) return sendJson(res, 429, { ok: false, error: 'rate-limited' }, cors);
    const parsed = await readJsonBody(req, 8192);
    if (parsed.error) return sendJson(res, parsed.status, { ok: false, error: parsed.error }, cors);
    const visitorId = typeof parsed.data.visitorId === 'string' ? parsed.data.visitorId.trim() : '';
    if (!VISITOR_RE.test(visitorId)) return sendJson(res, 400, { ok: false, error: 'invalid-visitor-id' }, cors);
    const chatId = `web:${visitorId}`;
    const presented = extractVisitorToken(req, url, visitorId);
    if (isClaimed(visitorId, chatId) && !verifyVisitorToken(visitorId, presented, sessionSecret)) {
      return sendJson(res, 403, { ok: false, error: 'visitor-already-claimed' }, cors);
    }
    claimedVisitors.add(visitorId);
    trackAttr(chatId, visitorId, parsed.data.attribution || parsed.data);
    const visitorToken = signVisitorToken(visitorId, sessionSecret);
    const isSecure = resolveSafeMediaBaseOrigin(req, publicBaseUrl).startsWith('https://');
    return sendJson(res, 200, { ok: true, visitorId, visitorToken }, { ...cors, 'Set-Cookie': buildVisitorCookie(visitorId, visitorToken, isSecure) });
  }

  function handleGetMessages(req, res, url, cors) {
    if (isRateLimited(`read-ip:${resolveClientIp(req)}`, maxIpPerMin * 3)) return sendJson(res, 429, { ok: false, error: 'rate-limited' }, cors);
    const visitorId = (url.searchParams.get('visitorId') || '').trim();
    if (!VISITOR_RE.test(visitorId)) return sendJson(res, 400, { ok: false, error: 'invalid-visitor-id' }, cors);
    if (requireVisitorToken && !verifyVisitorToken(visitorId, extractVisitorToken(req, url, visitorId), sessionSecret)) {
      return sendJson(res, 403, { ok: false, error: 'visitor-token-required' }, cors);
    }
    claimedVisitors.add(visitorId);
    const chatId = `web:${visitorId}`;
    const messages = store.messages.recent(chatId, 40).map((m) => ({
      id: m.id, speaker: m.speaker, text: maskOut(m.text, m.speaker === 'bot' ? formatText : null, companyPhones, chatId), at: m.at,
    }));
    const profile = exposeProfile ? (identityStitch?.getProfileByConv?.(chatId) ?? null) : null;
    return sendJson(res, 200, { ok: true, visitorId, chatId, state: handoff?.stateOf?.(chatId) ?? 'bot', profile, messages }, cors);
  }

  function handleStream(req, res, url, cors) {
    if (isRateLimited(`read-ip:${resolveClientIp(req)}`, maxIpPerMin * 3)) return sendJson(res, 429, { ok: false, error: 'rate-limited' }, cors);
    const visitorId = (url.searchParams.get('visitorId') || '').trim();
    if (!VISITOR_RE.test(visitorId)) return sendJson(res, 400, { ok: false, error: 'invalid-visitor-id' }, cors);
    if (requireVisitorToken && !verifyVisitorToken(visitorId, extractVisitorToken(req, url, visitorId), sessionSecret)) {
      return sendJson(res, 403, { ok: false, error: 'visitor-token-required' }, cors);
    }
    claimedVisitors.add(visitorId);
    const chatId = `web:${visitorId}`;
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', ...cors });
    res.flushHeaders?.();
    let set = streams.get(chatId);
    if (!set) { set = new Set(); streams.set(chatId, set); }
    set.add(res);
    res.write(`event: state\ndata: ${JSON.stringify({ chatId, state: handoff?.stateOf?.(chatId) ?? 'bot' })}\n\n`);
    const cleanup = () => { set.delete(res); if (set.size === 0) streams.delete(chatId); };
    req.on('close', cleanup);
    res.on('close', cleanup);
  }

  async function handlePostMessage(req, res, url, cors) {
    const clientIp = resolveClientIp(req);
    if (isRateLimited(`ip:${clientIp}`, maxIpPerMin)) return sendJson(res, 429, { ok: false, error: 'rate-limited' }, cors);
    const parsed = await readJsonBody(req, maxBodyBytes);
    if (parsed.error) return sendJson(res, parsed.status, { ok: false, error: parsed.error }, cors);
    const b = parsed.data;
    const visitorId = typeof b.visitorId === 'string' ? b.visitorId.trim() : '';
    if (!VISITOR_RE.test(visitorId)) return sendJson(res, 400, { ok: false, error: 'invalid-visitor-id' }, cors);
    if (isRateLimited(`vid:${visitorId}`, maxPerMin)) return sendJson(res, 429, { ok: false, error: 'rate-limited' }, cors);
    const chatId = `web:${visitorId}`;
    const tok = requireVisitorToken ? extractVisitorToken(req, url, visitorId) : '';
    const tokValid = requireVisitorToken && verifyVisitorToken(visitorId, tok, sessionSecret);
    if (requireVisitorToken && isClaimed(visitorId, chatId) && !tokValid) {
      return sendJson(res, 403, { ok: false, error: 'visitor-token-required' }, cors);
    }

    const baseOrigin = resolveSafeMediaBaseOrigin(req, publicBaseUrl);
    let resolvedPhotoUrl = typeof b.photoUrl === 'string' && b.photoUrl.trim() ? b.photoUrl.trim() : null;
    if (resolvedPhotoUrl) {
      if (resolvedPhotoUrl.startsWith('/api/webchat/media/')) {
        if (!LOCAL_MEDIA_PATH_RE.test(resolvedPhotoUrl)) return sendJson(res, 400, { ok: false, error: 'unsafe-photo-url' }, cors);
      } else {
        const checked = await validateExternalMediaUrl(resolvedPhotoUrl, { resolveDns: true });
        if (!checked.ok) return sendJson(res, 400, { ok: false, error: 'unsafe-photo-url' }, cors);
        resolvedPhotoUrl = checked.url;
      }
    }
    if (b.photoDataUrl) {
      const saved = saveInlinePhoto(b.photoDataUrl, baseOrigin, mediaDir);
      if (!saved || saved.error) return sendJson(res, 400, { ok: false, error: saved?.error || 'invalid-photo' }, cors);
      resolvedPhotoUrl = saved.photoUrl;
    }

    const text = typeof b.text === 'string' ? b.text.trim().slice(0, 4000) : '';
    const caption = typeof b.caption === 'string' ? b.caption.trim().slice(0, 1000) : (resolvedPhotoUrl && text ? text : '');
    const userName = typeof b.userName === 'string' ? b.userName.trim().slice(0, 80) : null;
    const imageInfo = resolvedPhotoUrl ? classifyImagePurpose({ caption: caption || text }) : null;

    if (identityStitch) {
      try {
        identityStitch.observeTurn({
          convId: chatId,
          channel: 'web-chat',
          displayName: userName,
          text: `${text} ${caption}`.trim(),
          labels: imageInfo?.labels ?? [],
          phoneVerified: false,
        });
      } catch (e) { log.warn?.('[webchat-gateway] observeTurn:', redact(e?.message)); }
    }

    const attr = trackAttr(chatId, visitorId, b.attribution || (b.pageUrl ? { landingUrl: b.pageUrl } : null));
    const parsedUpdate = webChatChannel.parse({
      visitorId,
      userName,
      text: text || null,
      caption: caption || null,
      photoUrl: resolvedPhotoUrl,
      pageUrl: typeof b.pageUrl === 'string' ? b.pageUrl.slice(0, 500) : null,
      messageId: b.messageId || `wc_${Date.now()}_${++msgSeq}`,
    });
    if (!parsedUpdate) return sendJson(res, 400, { ok: false, error: 'empty-message' }, cors);
    const update = attr ? { ...parsedUpdate, attribution: attr } : parsedUpdate;

    let issuedToken = null;
    if (requireVisitorToken) {
      claimedVisitors.add(visitorId);
      if (!tokValid) issuedToken = signVisitorToken(visitorId, sessionSecret);
    }
    const extraHdrs = issuedToken
      ? { ...cors, 'Set-Cookie': buildVisitorCookie(visitorId, issuedToken, baseOrigin.startsWith('https://')) }
      : cors;
    sendJson(res, 200, { ok: true, accepted: true, chatId, ...(issuedToken ? { visitorToken: issuedToken } : {}), imageCategory: imageInfo?.category ?? null, photoUrl: resolvedPhotoUrl }, extraHdrs);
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
    if (req.method === 'POST' && pathName === '/api/webchat/session') { void handleSession(req, res, url, cors); return true; }
    if (req.method === 'GET' && pathName === '/api/webchat/messages') { handleGetMessages(req, res, url, cors); return true; }
    if (req.method === 'GET' && pathName === '/api/webchat/stream') { handleStream(req, res, url, cors); return true; }
    if (req.method === 'POST' && pathName === '/api/webchat/messages') { void handlePostMessage(req, res, url, cors); return true; }
    if (req.method === 'GET' && pathName.startsWith('/api/webchat/media/')) { handleMedia(res, pathName, cors); return true; }
    sendJson(res, 404, { ok: false, error: 'not-found' }, cors);
    return true;
  }

  return { handler, notifyDeliver, notifyState, closeStreams };
}
