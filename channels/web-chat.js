// channels/web-chat.js — Adapter kênh hộp chat Website cho khách vãng lai (T1202, Spec 012).
// Tuân thủ contracts/channel.md, Điều I (chỉ gate gọi gửi), Điều VI (< 200 dòng, 0 dependency ngoài).
import { createHash, timingSafeEqual } from 'node:crypto';
import { plain, balanceTags } from '../packs/hs/style.js';

export const WEB_CHAT_MAX_TEXT = 4000;
const VISITOR_ID_RE = /^[A-Za-z0-9_-]{6,80}$/;

/** So sánh bí mật theo thời gian hằng để chống timing attack. */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

function getHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return undefined;
  const target = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === target) return headers[k];
  }
  return undefined;
}

function stableJson(v) {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : stableJson(x))).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableJson(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

/** Chuẩn hoá sự kiện hộp chat Website thành Update chuẩn; cô lập phiên theo visitorId. */
export function parse(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.visitorId !== 'string' || !VISITOR_ID_RE.test(raw.visitorId)) return null;

  const isStaff = raw.role === 'staff';
  const text = typeof raw.text === 'string' ? raw.text : null;
  const photoUrl = typeof raw.photoUrl === 'string' && raw.photoUrl.trim() ? raw.photoUrl.trim() : null;
  const caption = typeof raw.caption === 'string' ? raw.caption : null;
  const hasCards = Array.isArray(raw.cards) && raw.cards.length > 0;
  if (!isStaff && !text && !photoUrl && !caption && !hasCards) return null;

  const chatId = `web:${raw.visitorId}`;
  const staffId = raw.staffId != null && String(raw.staffId).trim() ? String(raw.staffId).trim() : 'staff';
  const userId = isStaff ? staffId : `visitor:${raw.visitorId}`;
  const userName = typeof raw.userName === 'string' && raw.userName.trim() ? raw.userName.trim() : null;
  const messageId = raw.messageId != null && String(raw.messageId).trim()
    ? String(raw.messageId).trim()
    : (raw.eventId != null && String(raw.eventId).trim() ? String(raw.eventId).trim() : null);
  const updateKey = raw.eventId != null && String(raw.eventId).trim()
    ? String(raw.eventId).trim()
    : (messageId ?? createHash('sha1').update(stableJson(raw)).digest('hex'));

  let event = 'unknown';
  if (isStaff) event = 'message.echo';
  else if (photoUrl) event = 'message.photo.received';
  else if (text != null || hasCards) event = 'message.text.received';

  return {
    updateKey,
    event,
    chatId,
    userId,
    userName,
    chatType: 'PRIVATE',
    text,
    photoUrl,
    voiceUrl: null,
    caption,
    messageId,
    pageUrl: typeof raw.pageUrl === 'string' ? raw.pageUrl : null,
    raw,
    isEcho: isStaff,
    appId: raw.appId != null ? String(raw.appId) : null,
    channel: 'web-chat',
  };
}

/** Khởi tạo adapter kênh hộp chat Website theo contracts/channel.md. */
export function createChannel({ secret = '', maxBufferPerChat = 50, onDeliver = null } = {}) {
  const limit = Math.max(1, Number.isFinite(maxBufferPerChat) ? Math.floor(maxBufferPerChat) : 50);
  const buffers = new Map();
  let seq = 0;

  async function deliver(chatId, text) {
    const id = String(chatId ?? '');
    const clean = plain(balanceTags(String(text ?? '')));
    const entry = { seq: ++seq, chatId: id, text: clean, at: new Date().toISOString() };
    let list = buffers.get(id);
    if (!list) {
      list = [];
      buffers.set(id, list);
    }
    list.push(entry);
    while (list.length > limit) list.shift();
    if (typeof onDeliver === 'function') await onDeliver(entry);
  }

  return {
    name: 'web-chat',
    maxText: WEB_CHAT_MAX_TEXT,
    parse,
    capabilities: { detectsHumanReplies: true },

    verifyWebhook(req) {
      if (!secret || typeof secret !== 'string') return false;
      const header = getHeader(req?.headers, 'x-webchat-secret');
      return typeof header === 'string' && safeEqual(header, secret);
    },

    sendText: deliver,
    deliver,

    drainMessages(chatId, afterSeq = 0) {
      const id = String(chatId ?? '');
      const after = Number(afterSeq) || 0;
      const list = buffers.get(id) ?? [];
      return list.filter((m) => m.seq > after).map((m) => ({ ...m }));
    },

    async typing(_chatId) {
      // Kênh WebChat không cần gọi API ngoài cho trạng thái đang gõ
    },

    async getMe() {
      return { id: 'web-chat', name: 'OZ Web Chat' };
    },
  };
}
