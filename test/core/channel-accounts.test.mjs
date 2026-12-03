// Kiểm thử TDD đỏ-trước cho core/channel-accounts.js (T1206):
// quản lý đa Fanpage / Zalo OA / WebChat / nick cá nhân mã hóa AES-256-GCM, nhân xưng, loại trừ và làm mới token.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { VALID_PLATFORMS, createChannelAccounts } from '../../core/channel-accounts.js';

const HEX_KEY_A = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const HEX_KEY_B = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
const FAKE_PHONE = '0912345678';

function makeClock(startIso = '2026-12-03T08:00:00.000Z') {
  let ms = Date.parse(startIso);
  return {
    now: () => new Date(ms),
    tick: (deltaMs) => { ms += deltaMs; return new Date(ms); },
  };
}

test('T1206: Điều VI & Điều I — core/channel-accounts.js < 240 dòng, 0 .sendText(, chỉ dùng node:sqlite, node:crypto, ./redact.js', () => {
  const src = readFileSync(join(process.cwd(), 'core/channel-accounts.js'), 'utf8');
  const lines = src.split('\n').length;
  assert.ok(lines < 240, `core/channel-accounts.js đang ${lines} dòng (phải < 240)`);
  assert.equal(src.includes('.sendText('), false, 'không được gọi .sendText(');
  const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.deepEqual(imports.sort(), ['./redact.js', 'node:crypto', 'node:sqlite']);
  assert.deepEqual([...VALID_PLATFORMS].sort(), [
    'fb_page', 'fb_personal', 'web_widget', 'zalo_bot', 'zalo_oa', 'zalo_personal',
  ]);
});

test('T1206: chấp nhận masterKey dạng hex 64 ký tự, base64 32 byte và Buffer 32 byte', (t) => {
  const rawBuf = randomBytes(32);
  const hexKey = rawBuf.toString('hex');
  const b64Key = rawBuf.toString('base64');

  const dir = mkdtempSync(join(tmpdir(), 't1206-keys-'));
  const dbPath = join(dir, 'accounts.db');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const sBuf = createChannelAccounts({ dbPath, masterKey: rawBuf });
  sBuf.upsertAccount({ accountId: 'acc_buf', platform: 'fb_page', accessToken: 'tok-buf-001' });
  sBuf.close();

  const sB64 = createChannelAccounts({ dbPath, masterKey: b64Key });
  assert.equal(sB64.getAccount('acc_buf', { includeSecrets: true }).accessToken, 'tok-buf-001');
  sB64.close();

  const sHex = createChannelAccounts({ dbPath, masterKey: hexKey });
  assert.equal(sHex.getAccount('acc_buf', { includeSecrets: true }).accessToken, 'tok-buf-001');
  sHex.close();
});

test('T1206: Điều IX — masterKey rỗng hoặc sai độ dài ném lỗi rõ ràng và tuyệt đối không lộ khóa', () => {
  const badKeys = [
    undefined,
    null,
    '',
    '   ',
    'short-bad-secret-value-999',
    'ab'.repeat(31),
    'g'.repeat(64),
    Buffer.alloc(16, 7),
    '!' + 'A'.repeat(42) + '=',
  ];
  for (const bad of badKeys) {
    assert.throws(
      () => createChannelAccounts({ masterKey: bad }),
      (err) => {
        if (typeof bad === 'string' && bad.trim().length > 0) {
          assert.equal(err.message.includes(bad.trim()), false, 'lỗi không được in lại masterKey');
        }
        return err instanceof Error && /masterKey/i.test(err.message);
      },
    );
  }
});

test('T1206: khởi tạo SQLite bật WAL, busy_timeout 5000, tạo bảng channel_accounts và chỉ mục ix_ca_ext', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 't1206-wal-'));
  const dbPath = join(dir, 'accounts.db');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const store = createChannelAccounts({ dbPath, masterKey: HEX_KEY_A });
  store.upsertAccount({ accountId: 'web_1', platform: 'web_widget', externalId: 'site_main' });
  store.close();

  const rawDb = new DatabaseSync(dbPath);
  const jm = rawDb.prepare('PRAGMA journal_mode').get();
  const cols = rawDb.prepare('PRAGMA table_info(channel_accounts)').all().map((c) => c.name);
  const idx = rawDb.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='channel_accounts'").all().map((r) => r.name);
  rawDb.close();

  assert.equal(String(jm.journal_mode).toLowerCase(), 'wal');
  assert.deepEqual(cols, [
    'account_id', 'platform', 'external_id', 'access_token_enc', 'refresh_token_enc',
    'webhook_secret_enc', 'token_expires_at', 'persona_json', 'excluded_users_json', 'enabled', 'updated_at',
  ]);
  assert.ok(idx.includes('ix_ca_ext'));
});

test('T1206: AES-256-GCM sinh ciphertext khác nhau mỗi lần mã hóa nhờ random IV 12 byte và không lộ plaintext trong DB', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 't1206-iv-'));
  const dbPath = join(dir, 'accounts.db');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const secretTok = 'mock-fb-page-secret-token-001';
  const store = createChannelAccounts({ dbPath, masterKey: HEX_KEY_A });
  store.upsertAccount({
    accountId: 'page_1',
    platform: 'fb_page',
    externalId: 'fb_page_1001',
    accessToken: secretTok,
    refreshToken: 'mock-refresh-token-001',
    webhookSecret: 'mock-webhook-secret-001',
  });
  store.close();

  const raw1 = new DatabaseSync(dbPath);
  const row1 = raw1.prepare('SELECT access_token_enc, refresh_token_enc, webhook_secret_enc FROM channel_accounts WHERE account_id = ?').get('page_1');
  raw1.close();

  assert.match(row1.access_token_enc, /^v1:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/);
  assert.equal(row1.access_token_enc.includes(secretTok), false);
  assert.equal(row1.refresh_token_enc.includes('mock-refresh-token-001'), false);
  assert.equal(row1.webhook_secret_enc.includes('mock-webhook-secret-001'), false);

  const store2 = createChannelAccounts({ dbPath, masterKey: HEX_KEY_A });
  store2.upsertAccount({ accountId: 'page_1', platform: 'fb_page', accessToken: secretTok });
  store2.close();

  const raw2 = new DatabaseSync(dbPath);
  const row2 = raw2.prepare('SELECT access_token_enc FROM channel_accounts WHERE account_id = ?').get('page_1');
  raw2.close();

  assert.notEqual(row2.access_token_enc, row1.access_token_enc);
});

test('T1206: giải mã với sai masterKey hoặc ciphertext bị sửa authTag đều ném lỗi không lộ khóa', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 't1206-tamper-'));
  const dbPath = join(dir, 'accounts.db');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const s1 = createChannelAccounts({ dbPath, masterKey: HEX_KEY_A });
  s1.upsertAccount({
    accountId: 'oa_1',
    platform: 'zalo_oa',
    externalId: 'oa_9001',
    accessToken: 'mock-oa-access-xyz',
  });
  s1.close();

  const sWrong = createChannelAccounts({ dbPath, masterKey: HEX_KEY_B });
  assert.equal(sWrong.getAccount('oa_1').hasAccessToken, true);
  assert.throws(
    () => sWrong.getAccount('oa_1', { includeSecrets: true }),
    (err) => !err.message.includes(HEX_KEY_A) && !err.message.includes(HEX_KEY_B) && !err.message.includes('mock-oa-access-xyz'),
  );
  sWrong.close();

  const rawDb = new DatabaseSync(dbPath);
  const cur = rawDb.prepare('SELECT access_token_enc FROM channel_accounts WHERE account_id = ?').get('oa_1');
  const parts = cur.access_token_enc.split(':');
  const lastChar = parts[3].slice(-1) === '0' ? '1' : '0';
  parts[3] = parts[3].slice(0, -1) + lastChar;
  rawDb.prepare('UPDATE channel_accounts SET access_token_enc = ? WHERE account_id = ?').run(parts.join(':'), 'oa_1');
  rawDb.close();

  const sTamper = createChannelAccounts({ dbPath, masterKey: HEX_KEY_A });
  t.after(() => sTamper.close());
  assert.throws(
    () => sTamper.getAccount('oa_1', { includeSecrets: true }),
    (err) => !err.message.includes(HEX_KEY_A) && !err.message.includes('mock-oa-access-xyz'),
  );
});

test('T1206: mặc định getAccount, findByExternalId và listAccounts KHÔNG BAO GIỜ lộ secret thô', (t) => {
  const store = createChannelAccounts({ masterKey: HEX_KEY_A });
  t.after(() => store.close());

  const upserted = store.upsertAccount({
    accountId: 'fb_main',
    platform: 'fb_page',
    externalId: 'page_111',
    accessToken: 'secret-page-tok-111',
    webhookSecret: 'secret-wh-111',
    persona: { name: 'Linh OZ', callSelf: 'em', callUser: 'anh/chị' },
    excludedUsers: ['boss_1'],
  });

  assert.equal(upserted.hasAccessToken, true);
  assert.equal(upserted.hasRefreshToken, false);
  assert.equal(upserted.hasWebhookSecret, true);
  assert.equal('accessToken' in upserted, false);
  assert.equal(JSON.stringify(upserted).includes('secret-page-tok-111'), false);

  const pub = store.getAccount('fb_main');
  assert.equal('accessToken' in pub, false);
  assert.equal('refreshToken' in pub, false);
  assert.equal('webhookSecret' in pub, false);
  assert.equal(JSON.stringify(pub).includes('secret-page-tok-111'), false);
  assert.equal(JSON.stringify(pub).includes('secret-wh-111'), false);

  const byExt = store.findByExternalId('fb_page', 'page_111');
  assert.equal('accessToken' in byExt, false);
  assert.equal(byExt.hasAccessToken, true);

  const listed = store.listAccounts({ includeSecrets: true });
  assert.equal(listed.length, 1);
  assert.equal('accessToken' in listed[0], false);
  assert.equal(JSON.stringify(listed).includes('secret-page-tok-111'), false);

  const full = store.getAccount('fb_main', { includeSecrets: true });
  assert.equal(full.accessToken, 'secret-page-tok-111');
  assert.equal(full.refreshToken, null);
  assert.equal(full.webhookSecret, 'secret-wh-111');
});

test('T1206: kiểm tra platform thuộc VALID_PLATFORMS và accountId hợp lệ', (t) => {
  const store = createChannelAccounts({ masterKey: HEX_KEY_A });
  t.after(() => store.close());

  assert.throws(() => store.upsertAccount({ accountId: '', platform: 'fb_page' }));
  assert.throws(() => store.upsertAccount({ accountId: 'tg_1', platform: 'telegram' }));
  assert.equal(store.getAccount('khong-ton-tai'), null);
  assert.equal(store.findByExternalId('fb_page', 'missing'), null);
});

test('T1206: findByExternalId định tuyến chính xác đa Fanpage fb_page và lọc listAccounts theo platform', (t) => {
  const store = createChannelAccounts({ masterKey: HEX_KEY_A });
  t.after(() => store.close());

  store.upsertAccount({
    accountId: 'fb_page_a',
    platform: 'fb_page',
    externalId: '100001',
    accessToken: 'tok-page-a',
    persona: { name: 'Fanpage Chính Ngạch', callSelf: 'em' },
  });
  store.upsertAccount({
    accountId: 'fb_page_b',
    platform: 'fb_page',
    externalId: '100002',
    accessToken: 'tok-page-b',
    persona: { name: 'Fanpage Chuyển Phát', callSelf: 'bên em' },
  });
  store.upsertAccount({
    accountId: 'oa_main',
    platform: 'zalo_oa',
    externalId: '100001',
    accessToken: 'tok-oa-main',
    persona: { name: 'Zalo OA OZ' },
  });

  const p2 = store.findByExternalId('fb_page', '100002', { includeSecrets: true });
  assert.equal(p2.accountId, 'fb_page_b');
  assert.equal(p2.accessToken, 'tok-page-b');
  assert.deepEqual(p2.persona, { name: 'Fanpage Chuyển Phát', callSelf: 'bên em' });

  const oa = store.findByExternalId('zalo_oa', '100001');
  assert.equal(oa.accountId, 'oa_main');

  const fbList = store.listAccounts({ platform: 'fb_page' });
  assert.deepEqual(fbList.map((a) => a.accountId), ['fb_page_a', 'fb_page_b']);
});

test('T1206: upsertAccount chỉ đổi persona giữ nguyên toàn bộ token mã hóa cũ và metadata chưa truyền', (t) => {
  const clock = makeClock();
  const store = createChannelAccounts({ masterKey: HEX_KEY_A, now: clock.now });
  t.after(() => store.close());

  store.upsertAccount({
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    externalId: 'zp_001',
    accessToken: 'tok-zp-keep',
    refreshToken: 'ref-zp-keep',
    webhookSecret: 'sec-zp-keep',
    tokenExpiresAt: '2026-12-03T12:00:00.000Z',
    persona: { style: 'ngan-gon' },
    excludedUsers: ['u_family', FAKE_PHONE],
    enabled: true,
  });

  clock.tick(60_000);
  store.upsertAccount({
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    persona: { style: 'than-mat', greeting: 'Dạ em chào anh' },
  });

  const updated = store.getAccount('nick_zalo_1', { includeSecrets: true });
  assert.equal(updated.externalId, 'zp_001');
  assert.equal(updated.accessToken, 'tok-zp-keep');
  assert.equal(updated.refreshToken, 'ref-zp-keep');
  assert.equal(updated.webhookSecret, 'sec-zp-keep');
  assert.equal(updated.tokenExpiresAt, '2026-12-03T12:00:00.000Z');
  assert.deepEqual(updated.persona, { style: 'than-mat', greeting: 'Dạ em chào anh' });
  assert.deepEqual(updated.excludedUsers, ['u_family', FAKE_PHONE]);
  assert.equal(updated.enabled, true);
  assert.equal(updated.updatedAt, '2026-12-03T08:01:00.000Z');
});

test('T1206: isExcludedUser kiểm tra theo userId và chuẩn hóa SĐT 0xxxxxxxxx an toàn', (t) => {
  const store = createChannelAccounts({ masterKey: HEX_KEY_A });
  t.after(() => store.close());

  assert.equal(store.isExcludedUser('missing_acc', { userId: 'u1', phone: FAKE_PHONE }), false);

  store.upsertAccount({
    accountId: 'nick_fb_1',
    platform: 'fb_personal',
    excludedUsers: ['fb_user_vip', `+84 ${FAKE_PHONE.slice(1, 4)}-${FAKE_PHONE.slice(4, 7)}-${FAKE_PHONE.slice(7)}`],
  });
  store.upsertAccount({
    accountId: 'nick_fb_2',
    platform: 'fb_personal',
    excludedUsers: [],
  });

  assert.equal(store.isExcludedUser('nick_fb_1'), false);
  assert.equal(store.isExcludedUser('nick_fb_1', { userId: 'fb_user_vip' }), true);
  assert.equal(store.isExcludedUser('nick_fb_1', { userId: 'khach_la' }), false);
  assert.equal(store.isExcludedUser('nick_fb_1', { phone: FAKE_PHONE }), true);
  assert.equal(store.isExcludedUser('nick_fb_1', { phone: `84${FAKE_PHONE.slice(1)}` }), true);
  assert.equal(store.isExcludedUser('nick_fb_1', { phone: `${FAKE_PHONE.slice(0, 4)}.${FAKE_PHONE.slice(4, 7)}.${FAKE_PHONE.slice(7)}` }), true);
  assert.equal(store.isExcludedUser('nick_fb_1', { phone: `0084 ${FAKE_PHONE.slice(1)}` }), true);
  assert.equal(store.isExcludedUser('nick_fb_2', { userId: 'fb_user_vip', phone: FAKE_PHONE }), false);
});

test('T1206: refreshExpiringTokens tự gia hạn zalo_oa sắp hết hạn và bỏ qua tài khoản còn hạn/tắt/nền tảng khác', async (t) => {
  const clock = makeClock('2026-12-03T08:00:00.000Z');
  const store = createChannelAccounts({ masterKey: HEX_KEY_A, now: clock.now });
  t.after(() => store.close());

  store.upsertAccount({
    accountId: 'oa_due',
    platform: 'zalo_oa',
    externalId: 'oa_111',
    accessToken: 'old-oa-acc-1',
    refreshToken: 'old-oa-ref-1',
    tokenExpiresAt: '2026-12-03T08:10:00.000Z',
    enabled: true,
  });
  store.upsertAccount({
    accountId: 'oa_expired',
    platform: 'zalo_oa',
    externalId: 'oa_222',
    accessToken: 'old-oa-acc-2',
    refreshToken: 'old-oa-ref-2',
    tokenExpiresAt: '2026-12-03T07:55:00.000Z',
    enabled: true,
  });
  store.upsertAccount({
    accountId: 'oa_fresh',
    platform: 'zalo_oa',
    externalId: 'oa_333',
    accessToken: 'keep-fresh',
    refreshToken: 'keep-fresh-ref',
    tokenExpiresAt: '2026-12-03T10:00:00.000Z',
    enabled: true,
  });
  store.upsertAccount({
    accountId: 'oa_disabled',
    platform: 'zalo_oa',
    externalId: 'oa_444',
    accessToken: 'old-disabled',
    refreshToken: 'old-disabled-ref',
    tokenExpiresAt: '2026-12-03T08:01:00.000Z',
    enabled: false,
  });
  store.upsertAccount({
    accountId: 'oa_no_rt',
    platform: 'zalo_oa',
    externalId: 'oa_555',
    accessToken: 'no-rt-acc',
    tokenExpiresAt: '2026-12-03T08:01:00.000Z',
    enabled: true,
  });
  store.upsertAccount({
    accountId: 'fb_due',
    platform: 'fb_page',
    externalId: 'page_666',
    accessToken: 'fb-acc',
    refreshToken: 'fb-ref',
    tokenExpiresAt: '2026-12-03T08:01:00.000Z',
    enabled: true,
  });

  const called = [];
  const report = await store.refreshExpiringTokens({
    withinMs: 15 * 60_000,
    refreshFn: async ({ accountId, externalId, refreshToken }) => {
      called.push({ accountId, externalId, refreshToken });
      return {
        accessToken: `new-acc-${accountId}`,
        refreshToken: `new-ref-${accountId}`,
        tokenExpiresAt: '2026-12-03T09:00:00.000Z',
      };
    },
  });

  assert.deepEqual(called.map((c) => c.accountId).sort(), ['oa_due', 'oa_expired']);
  assert.deepEqual(report.updated.slice().sort(), ['oa_due', 'oa_expired']);
  assert.deepEqual(report.failed, []);

  const refreshed = store.getAccount('oa_due', { includeSecrets: true });
  assert.equal(refreshed.accessToken, 'new-acc-oa_due');
  assert.equal(refreshed.refreshToken, 'new-ref-oa_due');
  assert.equal(refreshed.tokenExpiresAt, '2026-12-03T09:00:00.000Z');
  assert.equal(store.getAccount('oa_fresh', { includeSecrets: true }).accessToken, 'keep-fresh');
});

test('T1206: Điều IX — refreshExpiringTokens khi 1 tài khoản lỗi vẫn chạy tiếp tài khoản khác và che token khỏi báo cáo lỗi', async (t) => {
  const clock = makeClock('2026-12-03T08:00:00.000Z');
  const store = createChannelAccounts({ masterKey: HEX_KEY_A, now: clock.now });
  t.after(() => store.close());

  const leakedRt = 'secretRefreshTokenZaloOa998877665544332211';
  const leakedBearer = 'Bearer tokZaloLeaky9988776655';

  store.upsertAccount({
    accountId: 'oa_fail',
    platform: 'zalo_oa',
    externalId: 'oa_bad',
    accessToken: 'old-acc-bad',
    refreshToken: leakedRt,
    tokenExpiresAt: '2026-12-03T08:02:00.000Z',
  });
  store.upsertAccount({
    accountId: 'oa_empty_resp',
    platform: 'zalo_oa',
    externalId: 'oa_empty',
    accessToken: 'old-acc-empty',
    refreshToken: 'ref-empty-case',
    tokenExpiresAt: '2026-12-03T08:03:00.000Z',
  });
  store.upsertAccount({
    accountId: 'oa_ok',
    platform: 'zalo_oa',
    externalId: 'oa_good',
    accessToken: 'old-acc-good',
    refreshToken: 'ref-good-case',
    tokenExpiresAt: '2026-12-03T08:04:00.000Z',
  });

  const report = await store.refreshExpiringTokens({
    withinMs: 15 * 60_000,
    refreshFn: async ({ accountId }) => {
      if (accountId === 'oa_fail') {
        throw new Error(`Zalo 401 ${leakedBearer} rt=${leakedRt}`);
      }
      if (accountId === 'oa_empty_resp') return {};
      return {
        accessToken: 'fresh-acc-good',
        refreshToken: 'fresh-ref-good',
        tokenExpiresAt: '2026-12-03T09:30:00.000Z',
      };
    },
  });

  assert.deepEqual(report.updated, ['oa_ok']);
  assert.equal(report.failed.length, 2);
  const failItem = report.failed.find((f) => f.accountId === 'oa_fail');
  assert.ok(failItem);
  assert.equal(failItem.error.includes(leakedRt), false, 'không được lộ refreshToken trong báo cáo lỗi');
  assert.equal(failItem.error.includes('tokZaloLeaky9988776655'), false, 'không được lộ Bearer token');
  assert.equal(store.getAccount('oa_ok', { includeSecrets: true }).accessToken, 'fresh-acc-good');
  assert.equal(store.getAccount('oa_fail', { includeSecrets: true }).accessToken, 'old-acc-bad');
});

test('T1206: close() gọi nhiều lần an toàn không ném lỗi', () => {
  const store = createChannelAccounts({ masterKey: HEX_KEY_A });
  store.close();
  store.close();
});

test('T1206: xử lý tham số lỗi và giữ refreshToken cũ khi refreshFn không trả refreshToken mới', async (t) => {
  const clock = makeClock('2026-12-03T08:00:00.000Z');
  const store = createChannelAccounts({ masterKey: HEX_KEY_A, now: clock.now });
  t.after(() => store.close());

  assert.throws(() => store.upsertAccount({ accountId: 'a1', platform: 'fb_page', persona: [] }));
  assert.throws(() => store.upsertAccount({ accountId: 'a1', platform: 'fb_page', excludedUsers: 'bad' }));
  assert.throws(() => store.upsertAccount({ accountId: 'a1', platform: 'fb_page', tokenExpiresAt: 'not-a-date' }));
  await assert.rejects(() => store.refreshExpiringTokens({}));

  store.upsertAccount({
    accountId: 'oa_keep_rt',
    platform: 'zalo_oa',
    externalId: 'oa_777',
    accessToken: 'acc-1',
    refreshToken: 'rt-keep-1',
    tokenExpiresAt: '2026-12-03T08:05:00.000Z',
  });
  const report = await store.refreshExpiringTokens({
    withinMs: 15 * 60_000,
    refreshFn: async () => ({ accessToken: 'acc-2', tokenExpiresAt: '2026-12-03T09:05:00.000Z' }),
  });
  assert.deepEqual(report, { updated: ['oa_keep_rt'], failed: [] });
  const after = store.getAccount('oa_keep_rt', { includeSecrets: true });
  assert.equal(after.accessToken, 'acc-2');
  assert.equal(after.refreshToken, 'rt-keep-1');

  store.upsertAccount({ accountId: 'oa_keep_rt', platform: 'zalo_oa', webhookSecret: '' });
  assert.equal(store.getAccount('oa_keep_rt').hasWebhookSecret, false);
});
