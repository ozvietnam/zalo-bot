// channels/multi-channel.js — Bộ chia kênh đa mặt trận theo contracts/channel.md (T1401).
// Tuân thủ Điều I (chỉ core/gate.js gọi hàm gửi cửa; module này chỉ gọi target.deliver / target.deliverVoice),
// Điều VI (< 150 dòng, 0 dependency ngoài).

export const MULTI_CHANNEL_MAX_TEXT = 2000;

const PREFIX_ROUTES = [
  { key: 'zaloOa', prefixes: ['oa', 'zalo-oa'] },
  { key: 'messenger', prefixes: ['fb', 'messenger'] },
  { key: 'zaloPersonal', prefixes: ['zalo_personal'] },
  { key: 'fbPersonal', prefixes: ['fb_personal'] },
];

function resolveRoute(route, arg) {
  if (typeof route === 'function') return route(arg);
  if (route instanceof Map) return arg != null ? (route.get(arg) ?? null) : null;
  return route ?? null;
}

function makeErr(message, status = 404) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/** Khởi tạo bộ định tuyến kênh đầu ra đa mặt trận tương thích contracts/channel.md. */
export function createMultiChannel({ routes = {}, defaultRoute = null } = {}) {
  function resolveTarget(chatId) {
    const raw = String(chatId ?? '');
    if (!raw) {
      return { routeKey: 'default', accountId: null, targetId: '', target: resolveRoute(defaultRoute, null) };
    }

    if (raw.startsWith('web:')) {
      return {
        routeKey: 'web',
        accountId: null,
        targetId: raw,
        target: resolveRoute(routes.web, raw),
      };
    }

    for (const { key, prefixes } of PREFIX_ROUTES) {
      for (const prefix of prefixes) {
        if (raw.startsWith(`${prefix}:`)) {
          const rest = raw.slice(prefix.length + 1);
          const colon = rest.indexOf(':');
          const accountId = colon > 0 ? rest.slice(0, colon) : null;
          const targetId = colon > 0 ? rest.slice(colon + 1) : rest;
          return {
            routeKey: key,
            accountId,
            targetId,
            target: resolveRoute(routes[key], accountId),
          };
        }
      }
    }

    return {
      routeKey: 'default',
      accountId: null,
      targetId: raw,
      target: resolveRoute(defaultRoute, null),
    };
  }

  async function deliverToTarget(target, targetId, text) {
    if (!target) throw makeErr('multi-channel: không tìm thấy kênh đích phù hợp', 404);
    if (!targetId) throw makeErr('multi-channel: thiếu mã người nhận đích', 400);
    if (typeof target.deliver === 'function') {
      return target.deliver(targetId, text);
    }
    if (typeof target.deliverOutbound === 'function') {
      const out = await target.deliverOutbound({ threadId: targetId, text });
      if (out && out.sent === false) {
        throw makeErr(`multi-channel: bridge từ chối gửi (${out.reason || 'unknown'})`, 400);
      }
      return out;
    }
    throw makeErr('multi-channel: kênh đích chưa hỗ trợ hàm deliver', 500);
  }

  async function sendText(chatId, text) {
    const resolved = resolveTarget(chatId);
    const target = await resolved.target;
    return deliverToTarget(target, resolved.targetId, text);
  }

  async function sendVoice(chatId, voiceUrl) {
    const resolved = resolveTarget(chatId);
    const target = await resolved.target;
    if (!target) throw makeErr('multi-channel: không tìm thấy kênh đích cho tin thoại', 404);
    if (!resolved.targetId) throw makeErr('multi-channel: thiếu mã người nhận cho tin thoại', 400);
    if (typeof target.deliverVoice === 'function') {
      return target.deliverVoice(resolved.targetId, voiceUrl);
    }
    return deliverToTarget(target, resolved.targetId, `🔊 Tin thoại: ${String(voiceUrl ?? '')}`);
  }

  async function typing(chatId) {
    try {
      const resolved = resolveTarget(chatId);
      const target = await resolved.target;
      if (target && resolved.targetId && typeof target.typing === 'function') {
        await target.typing(resolved.targetId);
      }
    } catch {
      // Nuốt lỗi trạng thái đang gõ theo contracts/channel.md
    }
  }

  return {
    name: 'multi-channel',
    maxText: MULTI_CHANNEL_MAX_TEXT,
    capabilities: { detectsHumanReplies: true },
    parse: () => null,
    getMe: async () => ({ id: 'multi-channel', name: 'OZ Multi Channel' }),
    sendText,
    sendVoice,
    typing,
    resolveTarget,
  };
}
