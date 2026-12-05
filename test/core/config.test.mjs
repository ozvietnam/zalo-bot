import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, loadSharedConfig } from '../../core/config.js';

const min = { ZALO_BOT_TOKEN: 'x' };

test('mặc định với env tối thiểu', () => {
  const cfg = loadConfig(min);
  assert.equal(cfg.zaloToken, 'x');
  assert.equal(cfg.mode, 'webhook');
  assert.equal(cfg.port, 3010);
  assert.equal(cfg.webhookPath, '/webhook/zalo');
  assert.equal(cfg.mcpAuthHeader, 'Authorization');
  assert.equal(cfg.rateLimitPerMin, 10);
  assert.equal(cfg.capChatDay, 8);
  assert.equal(cfg.capAllDay, 300);
  assert.equal(cfg.sessionTtlMs, 7_200_000);
  assert.equal(cfg.humanIdleMs, 7_200_000);
  assert.equal(cfg.publicBaseUrl, 'https://chatbot.uythacnhapkhau.com');
  assert.equal(cfg.voiceReplies, 'summary');
  assert.equal(cfg.geminiTtsVoice, 'Aoede');
  assert.equal(cfg.capVoiceDay, 50);
  assert.equal(cfg.hotline, '0972 433 318');
  assert.ok(cfg.allowUsers instanceof Set && cfg.allowUsers.size === 0);
  assert.ok(cfg.staffUsers instanceof Set);
  assert.ok(cfg.companyPhones instanceof Set && cfg.companyPhones.has('0972433318') && cfg.companyPhones.size === 1);
  assert.deepEqual(cfg.bannedPatterns, []);
  assert.deepEqual(cfg.botNames, []);
  assert.equal(Object.isFrozen(cfg), true);
});

test('giá trị sai thì ném lỗi nêu tên khoá', () => {
  assert.throws(() => loadConfig({ ...min, ZALO_MODE: 'abc' }), /ZALO_MODE/);
  assert.throws(() => loadConfig({ ...min, VOICE_REPLIES: 'invalid' }), /VOICE_REPLIES/);
  assert.throws(() => loadConfig({ ...min, CAP_CHAT_DAY: '-1' }), /CAP_CHAT_DAY/);
  assert.throws(() => loadConfig({ ...min, CAP_ALL_DAY: 'x' }), /CAP_ALL_DAY/);
  assert.throws(() => loadConfig({ ...min, PORT: '0' }), /PORT/);
  assert.throws(() => loadConfig({ ...min, BANNED_PATTERNS: '(' }), /BANNED_PATTERNS/);
  assert.throws(() => loadConfig({}), /ZALO_BOT_TOKEN/);
});

test('ZALO-R3-05: đổi HOTLINE qua env vẫn luôn giữ DEFAULT_COMPANY_PHONES (0972433318) và chuẩn hoá 0084/840', () => {
  const s1 = loadSharedConfig({ HOTLINE: '0912345678' });
  assert.equal(s1.companyPhones.has('0972433318'), true);
  assert.equal(s1.companyPhones.has('0912345678'), true);

  const s2 = loadSharedConfig({ HOTLINE: '0084 911 222 333', COMPANY_PHONES: '+84 (0)988 777 666, 84 0933 444 555' });
  assert.equal(s2.companyPhones.has('0972433318'), true);
  assert.equal(s2.companyPhones.has('0911222333'), true);
  assert.equal(s2.companyPhones.has('0988777666'), true);
  assert.equal(s2.companyPhones.has('0933444555'), true);
});

test('danh sách, regex, số điện thoại', () => {
  const cfg = loadConfig({
    ...min,
    ZALO_MODE: 'polling',
    ALLOW_USERS: 'a, b ,,c',
    STAFF_USERS: 'u1',
    BANNED_PATTERNS: '0985\\D?559;;zzz',
    BOT_NAMES: 'OZ Bot, Bot',
    COMPANY_PHONES: '0985 559 918, +84 912 345 678, 84987654321',
    CAP_CHAT_DAY: '3',
  });
  assert.equal(cfg.mode, 'polling');
  assert.deepEqual([...cfg.allowUsers], ['a', 'b', 'c']);
  assert.deepEqual([...cfg.staffUsers], ['u1']);
  assert.equal(cfg.bannedPatterns[0].test('0985 559'), true);
  assert.equal(cfg.bannedPatterns.length, 2);
  assert.deepEqual(cfg.botNames, ['OZ Bot', 'Bot']);
  assert.deepEqual(cfg.companyPhones, new Set(['0972433318', '0985559918', '0912345678', '0987654321']));
  assert.equal(cfg.capChatDay, 3);
});

test('HUMAN_IDLE_MS là biến riêng, không dính SESSION_TTL_MS (T022)', () => {
  const cfg = loadConfig({ ...min, HUMAN_IDLE_MS: '2700000' });
  assert.equal(cfg.humanIdleMs, 2_700_000);
  assert.equal(cfg.sessionTtlMs, 7_200_000); // đổi ngưỡng nhường phòng không đổi hạn phiên
  const ngc = loadConfig({ ...min, SESSION_TTL_MS: '1800000' });
  assert.equal(ngc.humanIdleMs, 7_200_000);
  assert.throws(() => loadConfig({ ...min, HUMAN_IDLE_MS: '0' }), /HUMAN_IDLE_MS/);
});

test('ZALO_MODE không phân biệt hoa thường', () => {
  assert.equal(loadConfig({ ...min, ZALO_MODE: 'Polling' }).mode, 'polling');
  assert.equal(loadConfig({ ...min, ZALO_MODE: 'WEBHOOK' }).mode, 'webhook');
});

test('HOTLINE nạp từ biến môi trường, có mặc định', () => {
  assert.equal(loadConfig(min).hotline, '0972 433 318');
  assert.equal(loadConfig({ ...min, HOTLINE: '0912345678' }).hotline, '0912345678');
});

test('MENU_SO_0_3: cờ menu số 0–3 TẮT mặc định, bật bằng 1/true/yes (OZV-2326)', () => {
  assert.equal(loadConfig(min).menuSo03, false, 'Không set biến thì cờ phải TẮT (mặc định an toàn)');
  for (const bat of ['1', 'true', 'TRUE', 'Yes', 'yes']) {
    assert.equal(loadConfig({ ...min, MENU_SO_0_3: bat }).menuSo03, true, `MENU_SO_0_3=${bat} phải BẬT`);
  }
  for (const tat of ['0', 'false', 'on', 'bật', '']) {
    assert.equal(loadConfig({ ...min, MENU_SO_0_3: tat }).menuSo03, false, `MENU_SO_0_3=${tat} phải TẮT`);
  }
});

test('ZALO-R2-08 #5: loadSharedConfig không đòi ZALO_BOT_TOKEN, gộp normPhone(hotline) vào companyPhones', () => {
  const shared = loadSharedConfig({});
  assert.equal(Object.isFrozen(shared), true);
  assert.equal(shared.hotline, '0972 433 318');
  assert.deepEqual([...shared.companyPhones], ['0972433318']);
  assert.equal(shared.dataDir, './data');
  assert.equal(shared.voiceReplies, 'summary');
  assert.equal(shared.webchatPublicUrl, 'https://letan-web.uythacnhapkhau.com');
  assert.equal(shared.publicBaseUrl, 'https://chatbot.uythacnhapkhau.com');
  assert.deepEqual(shared.bannedPatterns, []);

  const custom = loadSharedConfig({
    HOTLINE: '+84 911 222 333',
    COMPANY_PHONES: '0985 559 918',
    BANNED_PATTERNS: 'secret-x;;no-go',
    STAFF_CHAT_ID: 'grp-staff',
    BOT_NAMES: 'Quyên, OZ',
    METRICS_TOKEN: 'tok-m',
    WEBCHAT_PUBLIC_URL: 'https://wc.example.test',
  });
  assert.deepEqual(custom.companyPhones, new Set(['0972433318', '0911222333', '0985559918']));
  assert.equal(custom.bannedPatterns.length, 2);
  assert.equal(custom.bannedPatterns[0].test('SECRET-X'), true);
  assert.equal(custom.staffChatId, 'grp-staff');
  assert.deepEqual(custom.botNames, ['Quyên', 'OZ']);
  assert.equal(custom.metricsToken, 'tok-m');
  assert.equal(custom.webchatPublicUrl, 'https://wc.example.test');
  assert.throws(() => loadSharedConfig({ PORT: '0' }), /PORT/);
  assert.throws(() => loadSharedConfig({ BANNED_PATTERNS: '(' }), /BANNED_PATTERNS/);
  assert.throws(() => loadConfig({}), /ZALO_BOT_TOKEN/);
});

test('ZALO-R3-05: đổi HOTLINE qua env vẫn luôn giữ DEFAULT_COMPANY_PHONES (0972433318) và chuẩn hoá 0084/840', () => {
  const s1 = loadSharedConfig({ HOTLINE: '0912345678' });
  assert.equal(s1.companyPhones.has('0972433318'), true);
  assert.equal(s1.companyPhones.has('0912345678'), true);

  const s2 = loadSharedConfig({ HOTLINE: '0084 911 222 333', COMPANY_PHONES: '+84 (0)988 777 666, 84 0933 444 555' });
  assert.equal(s2.companyPhones.has('0972433318'), true);
  assert.equal(s2.companyPhones.has('0911222333'), true);
  assert.equal(s2.companyPhones.has('0988777666'), true);
  assert.equal(s2.companyPhones.has('0933444555'), true);
});
