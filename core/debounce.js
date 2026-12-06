// core/debounce.js — Bộ gom tin rời rạc trước khi đưa vào engine.process (T1201, Spec 012).
// Thuần túy gom đầu vào theo convId; KHÔNG gửi tin ra khách (Điều I), KHÔNG log mã phòng đầy đủ (Điều IX).

const IMMEDIATE_CMD_RE = /^\//;
const BARE_DIGIT_RE = /^[0-9]$/;

/** Xác định lượt có cần xả ngay (0 ms trễ): lệnh nhân viên "/", phím tắt 0-9 không kèm ảnh, hoặc tin echo. */
export function isImmediateUpdate(update) {
  if (!update || typeof update !== 'object') return false;
  if (update.isEcho === true) return true;
  const text = typeof update.text === 'string' ? update.text.trim() : '';
  if (!text) return false;
  if (IMMEDIATE_CMD_RE.test(text)) return true;
  const hasMedia = Boolean(update.photoUrl)
    || (Array.isArray(update.photoUrls) && update.photoUrls.length > 0)
    || Boolean(update.voiceUrl);
  return !hasMedia && BARE_DIGIT_RE.test(text);
}

/** Gộp nhiều Update liên tiếp của cùng một hội thoại thành một Update thống nhất cho engine. */
export function mergeUpdates(updates) {
  if (!Array.isArray(updates) || updates.length === 0) return null;
  const list = updates.filter((u) => u && typeof u === 'object');
  if (list.length === 0) return null;

  const first = list[0];
  const latest = list[list.length - 1];
  const firstOf = (pick) => {
    for (const u of list) {
      const v = pick(u);
      if (v !== null && v !== undefined && v !== '') return v;
    }
    return null;
  };
  const lastOf = (pick) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const v = pick(list[i]);
      if (v !== null && v !== undefined && v !== '') return v;
    }
    return null;
  };

  const texts = [];
  const captions = [];
  const photoUrls = [];
  const seenPhotos = new Set();
  const addPhoto = (url) => {
    if (typeof url !== 'string') return;
    const clean = url.trim();
    if (!clean || seenPhotos.has(clean)) return;
    seenPhotos.add(clean);
    photoUrls.push(clean);
  };

  for (const u of list) {
    if (typeof u.text === 'string' && u.text.trim()) texts.push(u.text.trim());
    if (typeof u.caption === 'string' && u.caption.trim()) captions.push(u.caption.trim());
    addPhoto(u.photoUrl);
    if (Array.isArray(u.photoUrls)) {
      for (const url of u.photoUrls) addPhoto(url);
    }
  }

  const mergedKeys = list.map((u) => u.updateKey).filter(Boolean);
  const photoEvent = photoUrls.length > 0 ? firstOf((u) => (/image|photo/i.test(u.event || '') ? u.event : null)) : null;
  const event = photoEvent ?? firstOf((u) => (u.event && u.event !== 'unknown' ? u.event : null)) ?? first.event ?? null;
  const attribution = firstOf((u) => u.attribution);
  const pageUrl = firstOf((u) => u.pageUrl);

  return {
    updateKey: first.updateKey ?? mergedKeys[0] ?? null,
    event,
    chatId: firstOf((u) => u.chatId),
    userId: firstOf((u) => u.userId),
    userName: lastOf((u) => u.userName),
    chatType: firstOf((u) => u.chatType),
    text: texts.length > 0 ? texts.join('\n') : null,
    photoUrl: photoUrls[0] ?? null,
    photoUrls,
    voiceUrl: firstOf((u) => u.voiceUrl),
    caption: captions.length > 0 ? captions.join('\n') : null,
    messageId: first.messageId ?? latest.messageId ?? null,
    isEcho: list.some((u) => u.isEcho === true),
    appId: lastOf((u) => u.appId),
    channel: firstOf((u) => u.channel),
    ...(attribution ? { attribution } : {}),
    ...(pageUrl ? { pageUrl } : {}),
    mergedKeys,
    raw: list.length === 1 ? (first.raw ?? first) : list.map((u) => u.raw ?? u),
  };
}

/** Tạo bộ gom tin rời rạc theo cửa sổ trượt (sliding window) cho từng convId. */
export function createDebouncer({
  windowMs = 3500,
  maxBatch = 8,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  const limit = Math.max(1, Number.isFinite(maxBatch) ? Math.floor(maxBatch) : 8);
  const pending = new Map();

  function flushKey(key) {
    const entry = pending.get(key);
    if (!entry) return undefined;
    pending.delete(key);
    if (entry.timer != null) clearTimer(entry.timer);
    const merged = mergeUpdates(entry.updates);
    if (!merged) return undefined;
    return entry.onFlush(merged);
  }

  function push(convId, update, onFlush) {
    if (!update || typeof update !== 'object') return undefined;
    if (typeof onFlush !== 'function') throw new TypeError('debounce: thiếu hàm onFlush');
    const key = String(convId ?? update.chatId ?? '');

    if (!key || windowMs <= 0 || isImmediateUpdate(update)) {
      const prev = key ? flushKey(key) : undefined;
      if (prev && typeof prev.then === 'function') return prev.then(() => onFlush(update));
      return onFlush(update);
    }

    let entry = pending.get(key);
    if (entry) {
      if (entry.timer != null) clearTimer(entry.timer);
      entry.timer = null;
      entry.updates.push(update);
      entry.onFlush = onFlush;
    } else {
      entry = { updates: [update], onFlush, timer: null };
      pending.set(key, entry);
    }

    if (entry.updates.length >= limit) return flushKey(key);
    entry.timer = setTimer(() => { flushKey(key); }, windowMs);
    return undefined;
  }

  function flushAll() {
    const out = [];
    for (const key of [...pending.keys()]) out.push(flushKey(key));
    return out.some((r) => r && typeof r.then === 'function') ? Promise.all(out) : out;
  }

  return { push, flushAll, pendingCount: () => pending.size };
}
