// services/personal-bridge/index.js — Cầu nối tách rời cho Nick Zalo & Facebook chính chủ (T1207).
// Tuân thủ Điều I (0 gọi .sendText/.sendVoice, chỉ dùng sendViaSession tiêm vào),
// Điều II (chủ nick gõ tay -> im 100%, hủy ngay cả trong lúc chờ gõ 3-8s), Điều VI (< 240 dòng, 0 dependency ngoài).
import { createHash } from 'node:crypto';

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const MAX_TRACKED_IDS = 5000;

const cleanStr = (v) => (v != null && String(v).trim() ? String(v).trim() : null);
const sha1 = (v) => createHash('sha1').update(JSON.stringify(v)).digest('hex');

/** Chuẩn hoá SĐT VN (0xxxxxxxxx, +84..., 84..., 0084...) về dạng 0xxxxxxxxx để đối chiếu loại trừ. */
export function normalizePhone(raw) {
  const s = String(raw ?? '').normalize('NFKC').trim();
  if (!s || /[^0-9+\-.\s()]/.test(s)) return null;
  let d = s.replace(/\D/g, '');
  if (d.startsWith('0084') && d.length === 13) d = `0${d.slice(4)}`;
  else if (d.startsWith('84') && (d.length === 11 || d.length === 12)) d = `0${d.slice(2)}`;
  return d.length >= 9 && d.length <= 11 && d.startsWith('0') ? d : null;
}

function buildExcludedSet(list) {
  const set = new Set();
  for (const item of list ?? []) {
    const raw = cleanStr(item);
    if (!raw) continue;
    set.add(raw);
    const phone = normalizePhone(raw);
    if (phone) set.add(phone);
  }
  return set;
}

function isExcluded(excludedSet, ...candidates) {
  for (const c of candidates) {
    const raw = cleanStr(c);
    if (!raw) continue;
    if (excludedSet.has(raw)) return true;
    const phone = normalizePhone(raw);
    if (phone && excludedSet.has(phone)) return true;
  }
  return false;
}

function addBounded(set, value, max = MAX_TRACKED_IDS) {
  if (!value) return;
  if (set.has(value)) set.delete(value);
  set.add(value);
  while (set.size > max) set.delete(set.values().next().value);
}

/** Tạo cầu nối tách rời cho một tài khoản Zalo hoặc Facebook cá nhân chính chủ. */
export function createPersonalBridge({
  accountId,
  platform = 'zalo_personal',
  excludedUsers = [],
  minDelayMs = 3000,
  maxDelayMs = 8000,
  maxPerMinute = 6,
  maxPerHour = 60,
  forwardToCore,
  sendViaSession,
  onRateLimited = () => {},
  now = () => Date.now(),
  random = Math.random,
  wait = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
  const accId = cleanStr(accountId) ?? 'default';
  const plat = cleanStr(platform) ?? 'zalo_personal';
  const chatPrefix = `${plat}:${accId}:`;
  const excludedSet = buildExcludedSet(excludedUsers);
  const ownerActiveChats = new Set();
  const bridgeSentIds = new Set();
  const deliveredIdemKeys = new Set();
  const sentTimestamps = [];

  const minMs = Math.max(0, Number.isFinite(minDelayMs) ? Math.floor(minDelayMs) : 3000);
  const maxMs = Math.max(minMs, Number.isFinite(maxDelayMs) ? Math.floor(maxDelayMs) : 8000);
  const perMinLimit = Math.max(1, Number.isFinite(maxPerMinute) ? Math.floor(maxPerMinute) : 6);
  const perHourLimit = Math.max(1, Number.isFinite(maxPerHour) ? Math.floor(maxPerHour) : 60);

  const currentMs = () => {
    const v = now();
    return v instanceof Date ? v.getTime() : Number(v);
  };
  const threadKey = (raw) => {
    const s = cleanStr(raw);
    return s ? (s.startsWith(chatPrefix) ? s.slice(chatPrefix.length) : s) : null;
  };

  function countWindows(curMs) {
    let kept = 0;
    let inMin = 0;
    for (let i = 0; i < sentTimestamps.length; i++) {
      const age = curMs - sentTimestamps[i];
      if (age < HOUR_MS) {
        sentTimestamps[kept++] = sentTimestamps[i];
        if (age < MINUTE_MS) inMin++;
      }
    }
    sentTimestamps.length = kept;
    return { inMin, inHour: kept };
  }

  function checkRateLimit(tid, curMs) {
    const { inMin, inHour } = countWindows(curMs);
    const reason = inMin >= perMinLimit ? 'max-per-minute' : (inHour >= perHourLimit ? 'max-per-hour' : null);
    if (!reason) return false;
    try { onRateLimited({ accountId: accId, platform: plat, threadId: tid, reason }); } catch { /* bỏ qua */ }
    return true;
  }

  function nextDelayMs() {
    const raw = Number(random());
    const r = Number.isFinite(raw) ? Math.min(0.999999999999, Math.max(0, raw)) : 0;
    return minMs + Math.floor(r * (maxMs - minMs + 1));
  }

  async function emitToCore(update) {
    if (typeof forwardToCore !== 'function') throw new TypeError('personal-bridge: thiếu forwardToCore');
    return forwardToCore(update);
  }

  /** Lá chắn 1 & 2: lọc riêng tư, chuẩn hoá Update inbound, phát hiện chủ nick gõ tay phát isEcho. */
  async function handleSessionEvent(ev) {
    if (!ev || typeof ev !== 'object') return { action: 'ignored-invalid' };
    const tid = threadKey(ev.threadId);
    if (!tid) return { action: 'ignored-invalid' };
    if (isExcluded(excludedSet, ev.threadId, tid, ev.userId, ev.phone)) return { action: 'ignored-private' };

    const messageId = cleanStr(ev.messageId);
    const chatId = `${chatPrefix}${tid}`;
    const photoUrl = cleanStr(ev.photoUrl);
    const base = {
      chatId,
      userName: cleanStr(ev.userName),
      chatType: 'PRIVATE',
      photoUrl,
      voiceUrl: null,
      caption: typeof ev.caption === 'string' ? ev.caption : null,
      messageId,
      appId: null,
      channel: plat,
      raw: ev,
    };

    if (ev.direction === 'outbound') {
      if (messageId && bridgeSentIds.has(messageId)) return { action: 'ignored-bridge-echo', threadId: tid, messageId };
      // Ghi ownerActiveChats NGAY trước await forwardToCore để chặn kịp ca race trong wait(3-8s).
      ownerActiveChats.add(tid);
      const keyPart = messageId ?? sha1({ chatId, t: ev.timestamp ?? null, text: ev.text ?? null, photoUrl, echo: true });
      const echoUpdate = {
        ...base,
        updateKey: `${plat}:echo:${accId}:${keyPart}`,
        event: 'message.echo',
        isEcho: true,
        userId: `owner:${accId}`,
        text: ev.text || '',
      };
      const coreResult = await emitToCore(echoUpdate);
      return { action: 'owner-echo', threadId: tid, update: echoUpdate, coreResult };
    }

    if (ev.direction === 'inbound') {
      if (ownerActiveChats.has(tid)) return { action: 'ignored-owner-active', threadId: tid };
      const keyPart = messageId ?? sha1({ chatId, u: ev.userId ?? null, t: ev.timestamp ?? null, text: ev.text ?? null, photoUrl });
      const update = {
        ...base,
        updateKey: `${chatPrefix}${keyPart}`,
        event: photoUrl ? 'message.photo.received' : 'message.text.received',
        isEcho: false,
        userId: cleanStr(ev.userId) ?? tid,
        text: typeof ev.text === 'string' ? ev.text : null,
      };
      const coreResult = await emitToCore(update);
      return { action: 'forwarded', threadId: tid, update, coreResult };
    }

    return { action: 'ignored-unknown' };
  }

  /** Lá chắn 3: trễ gõ tự nhiên 3-8s, trần chống khoá nick, chống trùng idemKey và huỷ phút chót nếu chủ gõ. */
  async function deliverOutbound({ threadId, text, idemKey, userId, phone } = {}) {
    const tid = threadKey(threadId);
    if (!tid) return { sent: false, reason: 'missing-thread' };
    if (text == null || String(text).trim() === '') return { sent: false, reason: 'empty-text' };
    if (isExcluded(excludedSet, threadId, tid, userId, phone)) return { sent: false, reason: 'excluded-private' };
    if (ownerActiveChats.has(tid)) return { sent: false, reason: 'owner-active' };

    const key = cleanStr(idemKey);
    if (key && deliveredIdemKeys.has(key)) return { sent: true, duplicate: true };
    if (checkRateLimit(tid, currentMs())) return { sent: false, reason: 'rate-limited' };

    const delayMs = nextDelayMs();
    await wait(delayMs);

    if (ownerActiveChats.has(tid)) return { sent: false, reason: 'aborted-owner-typed' };
    if (isExcluded(excludedSet, threadId, tid, userId, phone)) return { sent: false, reason: 'excluded-private' };
    if (key && deliveredIdemKeys.has(key)) return { sent: true, duplicate: true };
    if (checkRateLimit(tid, currentMs())) return { sent: false, reason: 'rate-limited' };

    if (typeof sendViaSession !== 'function') throw new TypeError('personal-bridge: thiếu sendViaSession');
    const res = await sendViaSession({ threadId: tid, text, idemKey: key ?? idemKey });
    const messageId = cleanStr(res?.messageId);
    if (messageId) addBounded(bridgeSentIds, messageId);
    if (key) addBounded(deliveredIdemKeys, key);
    sentTimestamps.push(currentMs());
    return { sent: true, messageId, delayMs };
  }

  /** Trả phòng về bot khi chủ nick hoặc nhân viên bàn giao lại. */
  function releaseRoom(threadId) {
    const tid = threadKey(threadId);
    return { released: tid ? ownerActiveChats.delete(tid) : false, threadId: tid };
  }

  /** Thống kê phòng đang giữ và tần suất gửi trong phút/giờ. */
  function stats() {
    const { inMin, inHour } = countWindows(currentMs());
    return { accountId: accId, platform: plat, ownerActiveCount: ownerActiveChats.size, sentLastMinute: inMin, sentLastHour: inHour, bridgeSentCount: bridgeSentIds.size };
  }

  return { handleSessionEvent, deliverOutbound, releaseRoom, stats };
}
