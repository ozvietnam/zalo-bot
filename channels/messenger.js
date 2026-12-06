// channels/messenger.js — adapter kênh Facebook Fanpage Messenger, tuân thủ contracts/channel.md.
// Gửi nhận tin qua Meta Graph API Send API (v21.0).
import { createHash, createHmac } from 'node:crypto';
import { plain, balanceTags } from '../packs/hs/style.js';
import { isMetaCommentMarkerOnly } from '../core/hermes-cskh-playbook.js';

export const MESSENGER_MAX_TEXT = 2000;
// Hạn giờ gửi tin mặc định (OZV-763). Gửi tin phải nhanh hơn tra cứu; `channels/zalo-bot.js`
// để 40 giây vì nó còn tải tệp. Vận hành chỉnh qua `SEND_TIMEOUT_MS` (core/config.js).
export const MESSENGER_SEND_TIMEOUT_MS = 15_000;
const DEFAULT_BASE = 'https://graph.facebook.com/v21.0';

/** So sánh hai chuỗi theo thời gian hằng để chống tấn công timing. */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  if (x.length !== y.length || x.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

const cleanMeta = (v, max = 300) => {
  if (typeof v !== 'string' && !(typeof v === 'number' && Number.isFinite(v))) return null;
  const s = String(v).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max);
  return s || null;
};

/** Chuẩn hoá referral / quảng cáo / reply_to từ sự kiện Meta Messenger. */
export function chuanHoaReferralMeta(ev, msg) {
  const r = ev?.referral || ev?.postback?.referral || msg?.referral || msg?.reply_to?.referral || null;
  const reply = msg?.reply_to || null;
  if (!r && !reply) return null;
  const adId = cleanMeta(r?.ad_id);
  const postId = cleanMeta(r?.ads_context_data?.post_id ?? r?.post_id ?? reply?.story?.id);
  const ctwaClid = cleanMeta(r?.ctwa_clid);
  const refTag = cleanMeta(r?.ref);
  const adTitle = cleanMeta(r?.ads_context_data?.ad_title);
  const sourceUrl = cleanMeta(r?.referer_uri || r?.source_url || reply?.story?.url, 400);
  const replyToMid = cleanMeta(reply?.mid);
  if (!adId && !postId && !ctwaClid && !refTag && !adTitle && !sourceUrl && !replyToMid && !r?.source) return null;
  const kenhCon = (adId || ctwaClid || r?.source === 'ADS') ? 'facebook_ads'
    : (postId ? 'facebook_post' : (r ? 'messenger_referral' : 'messenger_reply'));
  return { nguonChinh: 'facebook', kenhCon, adId, postId, ctwaClid, refTag, adTitle, sourceUrl, replyToMid };
}

/** Chuẩn hóa một sự kiện messaging thô thành Update chuẩn của hệ thống. */
function parseEvent(ev) {
  if (!ev || typeof ev !== 'object') return null;
  const msg = ev.message, unsend = ev.message_unsend, postback = ev.postback, standAloneRef = ev.referral;
  if (!msg && !unsend && !postback && !standAloneRef) return null;

  const isEcho = Boolean(msg?.is_echo);
  const senderId = ev.sender?.id != null ? String(ev.sender.id) : null;
  const recipientId = ev.recipient?.id != null ? String(ev.recipient.id) : null;
  const chatId = isEcho ? recipientId : senderId;
  const userId = isEcho ? recipientId : senderId;

  let event = 'unknown';
  let text = typeof msg?.text === 'string' ? msg.text : null;
  let photoUrl = null;
  let voiceUrl = null;

  if (unsend) {
    event = 'message.unsend';
  } else if (isEcho) {
    event = 'message.echo';
  } else if (postback && !msg) {
    event = 'message.postback.received';
    text = postback.title || postback.payload || '[postback]';
  } else if (standAloneRef && !msg && !postback) {
    event = 'message.referral.received';
    text = standAloneRef?.ads_context_data?.ad_title || (standAloneRef?.ref ? `Xin chào (${String(standAloneRef.ref).slice(0, 80)})` : 'Xin chào');
  }

  if (msg && !unsend) {
    const attachments = Array.isArray(msg.attachments) ? msg.attachments : [];
    for (const att of attachments) {
      const type = att?.type;
      const payload = att?.payload || {};
      if (type === 'image') {
        if (payload.sticker_id != null) {
          if (text == null) text = '[nhãn dán]';
        } else {
          if (!photoUrl && payload.url) photoUrl = payload.url;
        }
      } else if (type === 'audio') {
        if (!voiceUrl && payload.url) voiceUrl = payload.url;
        if (text == null) text = '[thoại]';
      } else if (type === 'location') {
        if (text == null) text = '[vị trí]';
      } else if (type === 'sticker') {
        if (text == null) text = '[nhãn dán]';
      } else {
        if (text == null && type) text = `[${type}]`;
      }
    }

    if (!isEcho) event = voiceUrl ? 'message.voice.received' : (photoUrl ? 'message.photo.received' : (text != null ? 'message.text.received' : event));
  }

  const messageId = msg?.mid != null ? String(msg.mid) : (unsend?.mid != null ? String(unsend.mid) : null);
  const appId = msg?.app_id != null ? String(msg.app_id) : null;
  const updateKey = messageId ?? createHash('sha1').update(JSON.stringify(ev)).digest('hex');
  const attribution = chuanHoaReferralMeta(ev, msg);

  return {
    updateKey, event, chatId, userId, userName: null, chatType: 'PRIVATE',
    text, photoUrl, voiceUrl, caption: null, messageId, raw: ev, isEcho, appId,
    ...(!isEcho && !photoUrl && !voiceUrl && isMetaCommentMarkerOnly(text) ? { isCommentMarker: true } : {}),
    ...(attribution ? { attribution } : {}),
  };
}

/** Phân tích toàn bộ các messaging event trong payload Meta Webhook. */
export function parseAll(raw) {
  if (!raw || typeof raw !== 'object') return [];
  const events = [];
  if (Array.isArray(raw.entry)) {
    for (const entry of raw.entry) {
      if (Array.isArray(entry?.messaging)) {
        for (const ev of entry.messaging) events.push(ev);
      }
    }
  } else if (Array.isArray(raw.messaging)) {
    for (const ev of raw.messaging) events.push(ev);
  } else if (raw.sender && (raw.message || raw.message_unsend || raw.postback || raw.referral)) {
    events.push(raw);
  }

  const list = [];
  for (const ev of events) {
    const u = parseEvent(ev);
    if (u) list.push(u);
  }
  return list;
}

/** Phân tích sự kiện đầu tiên trong payload Meta Webhook. */
export function parse(raw) {
  const list = parseAll(raw);
  return list.length > 0 ? list[0] : null;
}

/**
 * Khởi tạo adapter kênh Messenger theo hợp đồng channel.md.
 * `sendTimeoutMs`: hạn giờ cho lời gọi gửi tin (OZV-763). BẮT BUỘC có hạn giờ —
 * `sendText` chạy trong khoá hàng đợi theo hội thoại (core/webhook.js →
 * core/store/queue.js → core/engine.js → core/gate.js), fetch treo vô hạn ở đây
 * giữ khoá vĩnh viễn nên bot im hẳn với đúng khách đó. Khi nào nơi dựng kênh (hiện
 * `server.js` chỉ dựng `zalo-bot`) bật kênh này thì truyền `config.sendTimeoutMs`
 * (biến `SEND_TIMEOUT_MS`) vào — đừng nhúng số vào mã gọi.
 */
export function createChannel({
  pageToken,
  appSecret,
  verifyToken,
  baseUrl = DEFAULT_BASE,
  fetchImpl = fetch,
  sendTimeoutMs = MESSENGER_SEND_TIMEOUT_MS,
} = {}) {
  const cleanBase = baseUrl.replace(/\/$/, '');

  /** Che pageToken trong mọi mẩu chữ đi ra lỗi/log (Điều IX). */
  const che = (s) => (pageToken && typeof s === 'string' ? s.replaceAll(pageToken, '[REDACTED]') : s);

  function verifyChallenge(req) {
    if (!req?.url) return { ok: false };
    try {
      const u = new URL(req.url, 'http://localhost');
      const mode = u.searchParams.get('hub.mode');
      const token = u.searchParams.get('hub.verify_token');
      const challenge = u.searchParams.get('hub.challenge');
      if (mode === 'subscribe' && verifyToken && safeEqual(token, verifyToken)) {
        return { ok: true, challenge: String(challenge ?? '') };
      }
    } catch {
      // Bỏ qua lỗi URL không hợp lệ
    }
    return { ok: false };
  }

  function verifyWebhook(req) {
    if (!appSecret || typeof appSecret !== 'string') return false;
    const header = req?.headers?.['x-hub-signature-256'];
    if (typeof header !== 'string') return false;
    const raw = req?.rawBody ?? req?.body ?? '';
    if (!Buffer.isBuffer(raw) && typeof raw !== 'string') return false;
    try {
      const hmac = 'sha256=' + createHmac('sha256', appSecret).update(raw).digest('hex');
      return safeEqual(header, hmac);
    } catch {
      return false;
    }
  }

  async function typing(chatId) {
    try {
      await fetchImpl(`${cleanBase}/me/messages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${pageToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          recipient: { id: String(chatId) },
          sender_action: 'typing_on',
        }),
      });
    } catch {
      // Nuốt lỗi mạng / API khi bật hiệu ứng đang gõ
    }
  }

  async function deliver(chatId, text) {
    const clean = plain(balanceTags(String(text ?? '')));
    let res;
    try {
      res = await fetchImpl(`${cleanBase}/me/messages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${pageToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          recipient: { id: String(chatId) },
          message: { text: clean },
          messaging_type: 'RESPONSE',
        }),
        signal: AbortSignal.timeout(sendTimeoutMs),
      });
    } catch (e) {
      // Quá hạn giờ hoặc lỗi mạng là lỗi TẠM: gate xử theo lối đã có (như packs/hs/vision.js),
      // không ném lỗi thô ra ngoài hàng đợi.
      const laQuaHan = e?.name === 'TimeoutError' || e?.name === 'AbortError';
      const desc = laQuaHan ? `quá ${sendTimeoutMs} ms không phản hồi` : String(e?.message ?? e);
      const err = new Error(`Messenger gửi tin lỗi: ${che(desc)}`);
      err.status = Number(e?.status) || 504;
      err.tamThoi = true;
      throw err;
    }

    if (!res.ok) {
      let desc = `HTTP ${res.status}`, errCode = 0, errSub = 0;
      try {
        const raw = typeof res.text === 'function' ? await res.text() : '';
        try {
          const data = JSON.parse(raw);
          errCode = Number(data?.error?.code || 0);
          errSub = Number(data?.error?.error_subcode || 0);
          desc = data?.error?.message || data?.message || raw || desc;
        } catch {
          if (raw) desc = raw;
        }
      } catch {
        // Bỏ qua lỗi đọc response
      }
      if (pageToken && typeof desc === 'string') {
        desc = desc.replaceAll(pageToken, '[REDACTED]');
      }
      const err = new Error(`Messenger gửi tin lỗi: ${desc}`);
      err.status = res.status;
      if (errCode === 10 || errSub === 2018278 || /outside of allowed window|24[\s-]*hour/i.test(desc)) {
        err.outside24hWindow = true;
        err.tamThoi = false;
      }
      throw err;
    }
  }

  return {
    name: 'messenger',
    maxText: MESSENGER_MAX_TEXT,
    parse,
    parseAll,
    sendText: deliver,
    deliver,
    typing,
    verifyWebhook,
    verifyChallenge,
    capabilities: { detectsHumanReplies: true },
  };
}
