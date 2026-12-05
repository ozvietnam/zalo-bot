// Cấu hình có kiểm tra, đóng băng. Lỗi nêu rõ tên biến để người vận hành sửa nhanh.
import { DEFAULT_HOTLINE, normPhoneDigits } from './sdt.js';

const MODES = ['webhook', 'polling'];

const str = (env, k, def = '') => {
  const v = env[k];
  return v === undefined || String(v).trim() === '' ? def : String(v).trim();
};

function int(env, k, def, min = 0) {
  const raw = str(env, k, '');
  if (raw === '') return def;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min) throw new Error(`${k} phải là số nguyên >= ${min} (nhận "${raw}")`);
  return n;
}

const list = (env, k, sep = ',') =>
  str(env, k).split(sep).map((s) => s.trim()).filter(Boolean);

function patterns(env, k) {
  return list(env, k, ';').map((src) => {
    try { return new RegExp(src, 'i'); } catch (e) { throw new Error(`${k}: mẫu regex không hợp lệ "${src}" (${e.message})`); }
  });
}

/** Đọc cấu hình dùng chung cho cả bot Zalo lẫn WebChat/Omnichannel (không bắt buộc ZALO_BOT_TOKEN). */
export function loadSharedConfig(env = process.env) {
  const voiceReplies = str(env, 'VOICE_REPLIES', 'summary').toLowerCase();
  if (!['off', 'summary', 'always'].includes(voiceReplies)) {
    throw new Error(`VOICE_REPLIES phải là off | summary | always (nhận "${voiceReplies}")`);
  }
  const hotline = str(env, 'HOTLINE', DEFAULT_HOTLINE);
  const companyPhones = new Set([
    ...list(env, 'COMPANY_PHONES').map(normPhoneDigits),
    normPhoneDigits(hotline),
  ].filter(Boolean));

  return Object.freeze({
    port: int(env, 'PORT', 3010, 1),
    webhookPath: str(env, 'ZALO_WEBHOOK_PATH', '/webhook/zalo'),
    webhookSecret: str(env, 'ZALO_WEBHOOK_SECRET'),
    mcpUrl: str(env, 'OZ_MCP_URL', 'https://mcp.uythacnhapkhau.com/mcp'),
    mcpToken: str(env, 'OZ_MCP_TOKEN'),
    mcpAuthHeader: str(env, 'OZ_MCP_AUTH_HEADER', 'Authorization'),
    geminiKey: str(env, 'GEMINI_API_KEY'),
    geminiModel: str(env, 'GEMINI_MODEL', 'gemini-flash-latest'),
    rateLimitPerMin: int(env, 'RATE_LIMIT_PER_MIN', 10, 1),
    allowUsers: new Set(list(env, 'ALLOW_USERS')),
    staffUsers: new Set(list(env, 'STAFF_USERS')),
    staffChatId: str(env, 'STAFF_CHAT_ID'),
    dataDir: str(env, 'DATA_DIR', './data'),
    companyPhones,
    capChatDay: int(env, 'CAP_CHAT_DAY', 8, 0),
    capGroupDay: int(env, 'CAP_GROUP_DAY', 200, 0),
    capAllDay: int(env, 'CAP_ALL_DAY', 300, 0),
    sessionTtlMs: int(env, 'SESSION_TTL_MS', 7_200_000, 1),
    // Khoảng lặng để phòng 'human' tự về 'bot' (Điều II). Biến riêng, KHÔNG dùng SESSION_TTL_MS: hết hạn
    // phiên hội thoại và nhường phòng cho người là hai việc khác nhau, vận hành chỉnh độc lập.
    humanIdleMs: int(env, 'HUMAN_IDLE_MS', 7_200_000, 1),
    hotline,
    bannedPatterns: Object.freeze(patterns(env, 'BANNED_PATTERNS')),
    botNames: Object.freeze(list(env, 'BOT_NAMES')),
    publicBaseUrl: str(env, 'PUBLIC_BASE_URL', 'https://chatbot.uythacnhapkhau.com'),
    voiceReplies,
    geminiTtsVoice: str(env, 'GEMINI_TTS_VOICE', 'Aoede'),
    geminiTtsPrompt: str(env, 'GEMINI_TTS_PROMPT', 'giọng nữ trẻ, miền Bắc, dịu dàng, ấm áp, lễ phép'),
    geminiTtsModel: str(env, 'GEMINI_TTS_MODEL', 'gemini-2.5-flash-preview-tts'),
    capVoiceDay: int(env, 'CAP_VOICE_DAY', 50, 0),
    // Hạn giờ khâu voice (OZV-709). Hai lời gọi này nằm TRONG khoá hàng đợi theo người:
    // treo không hạn giờ = khoá làn tin của khách đó vĩnh viễn, bot im hẳn.
    geminiTtsTimeoutMs: int(env, 'GEMINI_TTS_TIMEOUT_MS', 30_000, 1),
    ffmpegTimeoutMs: int(env, 'FFMPEG_TIMEOUT_MS', 20_000, 1),
    // Lượt phải đợi Cổng quá ngần này mili giây thì gửi câu "đang tra" (issue #168, mục ≤ 3 giây).
    dangTraSauMs: int(env, 'DANG_TRA_SAU_MS', 1500, 0),
    // Đã báo "đang tra" mà lượt vẫn chưa xong sau ngần này (tính từ đầu lượt) → một câu tạm
    // "Cổng đang bận" đúng giọng, không để khách im (OZV-496 lỗi 2; QA thật 12/11 im 120 giây). 0 = tắt.
    cauTamSauMs: int(env, 'CAU_TAM_SAU_MS', 120_000, 0),
    // Hạn giờ cho lời gọi gửi tin của adapter kênh (OZV-763). Gửi tin nằm trong khoá hàng đợi
    // theo hội thoại, fetch treo vô hạn giữ khoá vĩnh viễn → bot im hẳn với đúng khách đó.
    // 15 giây: gửi tin phải nhanh hơn tra cứu (`channels/zalo-bot.js` để 40 giây vì còn tải tệp).
    sendTimeoutMs: int(env, 'SEND_TIMEOUT_MS', 15_000, 1),
    // OZV-2326: cờ bật menu số 0–3 cuối tin Giọng Quyên — mặc định TẮT để chuyển đường tin sang
    // main không tự bật menu chưa được CEO duyệt với khách thật. Quy ước bật giống `core/digest-scan.js:30`
    // (1/true/yes, không phân biệt hoa thường). Gói hs đọc trực tiếp env lúc render (`packs/hs/giong-quyen.js:118`)
    // vì gói không nhận config; field này để config.test.mjs khoá khuôn và tài liệu vận hành có chỗ dẫn.
    menuSo03: /^(1|true|yes)$/i.test(str(env, 'MENU_SO_0_3', '')),
    metricsToken: str(env, 'METRICS_TOKEN', ''),
    webchatPublicUrl: str(env, 'WEBCHAT_PUBLIC_URL', 'https://letan-web.uythacnhapkhau.com'),
  });
}

export function loadConfig(env = process.env) {
  const zaloToken = str(env, 'ZALO_BOT_TOKEN');
  if (!zaloToken) throw new Error('ZALO_BOT_TOKEN là bắt buộc');
  const mode = str(env, 'ZALO_MODE', 'webhook').toLowerCase();
  if (!MODES.includes(mode)) throw new Error(`ZALO_MODE phải là ${MODES.join(' | ')} (nhận "${mode}")`);
  return Object.freeze({
    zaloToken,
    mode,
    ...loadSharedConfig(env),
  });
}
