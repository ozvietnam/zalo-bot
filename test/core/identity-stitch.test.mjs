// Kiểm thử T1203: khâu nối hồ sơ đa kênh theo SĐT & tóm tắt ký ức Tầng 2 (TDD đỏ-trước).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../../core/store.js';
import { findLeak } from '../../core/redact.js';
import { createIdentityStitch } from '../../core/identity-stitch.js';
import { createMemorySummary } from '../../core/memory-summary.js';

const FAKE_PHONE_1 = '0912345678';
const FAKE_PHONE_2 = '0987654321';
const HS8 = '8413' + '7090';
const HS10 = '8413' + '709090';

function makeClock(startIso = '2026-12-03T01:00:00.000Z') {
  let ms = Date.parse(startIso);
  return {
    now: () => new Date(ms),
    tick: (deltaMs = 60_000) => { ms += deltaMs; return new Date(ms); },
  };
}

test('T1203: khởi tạo SQLite tệp bật WAL, busy_timeout 5000 và bền dữ liệu sau khi đóng mở', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 't1203-stitch-'));
  const dbPath = join(dir, 'stitch.db');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const s1 = createIdentityStitch({ dbPath });
  s1.observeTurn({ convId: 'web:vis_wal', channel: 'web-chat', displayName: 'Anh Hải', text: `số em ${FAKE_PHONE_1}` });
  s1.close();

  const rawDb = new DatabaseSync(dbPath);
  const jm = rawDb.prepare('PRAGMA journal_mode').get();
  const tables = rawDb.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
  rawDb.close();
  assert.equal(String(jm.journal_mode).toLowerCase(), 'wal');
  assert.ok(tables.includes('person_profiles'));
  assert.ok(tables.includes('person_links'));

  const s2 = createIdentityStitch({ dbPath });
  t.after(() => s2.close());
  const p = s2.getProfileByConv('web:vis_wal');
  assert.ok(p);
  assert.equal(p.hasPhone, true);
  assert.equal(p.displayName, 'Anh Hải');
  assert.equal(s2.getRawPhoneForLead('web:vis_wal'), FAKE_PHONE_1);
});

test('T1203: tạo hồ sơ tạm trước khi có SĐT và trả null nếu conv chưa tồn tại', (t) => {
  const stitch = createIdentityStitch();
  t.after(() => stitch.close());

  assert.equal(stitch.getProfileByConv('chua-ton-tai'), null);
  assert.equal(stitch.getRawPhoneForLead('chua-ton-tai'), null);

  const p = stitch.observeTurn({
    convId: 'web:vis_01',
    channel: 'web-chat',
    displayName: 'Chị Mai',
    text: 'Cho em hỏi giá cước hàng nhựa',
    labels: ['Hỏi Cước'],
    interests: [{ mon: 'hạt nhựa PP', hs: '39021090' }],
  });

  assert.match(p.personId, /^p_[0-9a-f]{12}$/);
  assert.equal(p.hasPhone, false);
  assert.equal(p.maskedPhone, null);
  assert.equal(p.displayName, 'Chị Mai');
  assert.deepEqual(p.labels.map((l) => l.nhan), ['hoi-cuoc']);
  assert.equal(p.interests[0].mon, 'hạt nhựa PP');
  assert.equal(p.linkedConvs.length, 1);
  assert.equal(p.linkedConvs[0].convId, 'web:vis_01');
  assert.equal(p.linkedConvs[0].channel, 'web-chat');
});

test('T1203: Điều IX — getProfileByConv tuyệt đối không lộ SĐT thô, getRawPhoneForLead giữ số gốc', (t) => {
  const stitch = createIdentityStitch();
  t.after(() => stitch.close());

  stitch.observeTurn({
    convId: 'zb_priv_1',
    channel: 'zalo-bot',
    displayName: 'Anh Long',
    text: `Liên hệ +84 ${FAKE_PHONE_1.slice(1, 4)} ${FAKE_PHONE_1.slice(4, 7)} ${FAKE_PHONE_1.slice(7)} giúp anh`,
  });

  const pub = stitch.getProfileByConv('zb_priv_1');
  const serialized = JSON.stringify(pub);
  assert.equal(pub.hasPhone, true);
  assert.equal(pub.maskedPhone, '***');
  assert.equal('phone' in pub, false);
  assert.equal(serialized.includes(FAKE_PHONE_1), false);
  assert.equal(serialized.includes(FAKE_PHONE_1.slice(-6)), false);
  assert.equal(stitch.getRawPhoneForLead('zb_priv_1'), FAKE_PHONE_1);
});

test('T1203: khâu nối 3 mặt trận Zalo Bot ↔ WebChat ↔ Messenger khi cùng SĐT', (t) => {
  const clock = makeClock();
  const stitch = createIdentityStitch({ now: clock.now });
  t.after(() => stitch.close());

  const zaloProf = stitch.observeTurn({
    convId: 'zb_1',
    channel: 'zalo-bot',
    displayName: 'Anh Minh',
    text: `SĐT anh là ${FAKE_PHONE_1}`,
    phoneVerified: true,
    labels: ['co-sdt'],
    interests: [{ mon: 'máy bơm ly tâm', hs: HS8 }],
  });
  clock.tick();

  stitch.observeTurn({
    convId: 'web:vis_9',
    channel: 'web-chat',
    text: 'Cho em hỏi cước 50kg từ Quảng Châu về HN',
    labels: ['hoi-cuoc'],
    interests: ['van bi đồng'],
  });
  clock.tick();

  // WebChat chưa xác thực OTP chỉ lưu lead_phone cho Đơn nháp, chưa gán phoneVerified
  const stitchedWeb = stitch.observeTurn({
    convId: 'web:vis_9',
    channel: 'web-chat',
    text: `Gọi lại ${FAKE_PHONE_1.slice(0, 4)}.${FAKE_PHONE_1.slice(4, 7)}.${FAKE_PHONE_1.slice(7)} nhé`,
    phoneVerified: true, // WebChat chỉ khâu nối đa kênh khi SĐT đã xác thực (ZALO-R2-03)
  });
  clock.tick();

  const stitchedFb = stitch.observeTurn({
    convId: 'fb:10099',
    channel: 'messenger',
    displayName: 'Minh Nguyen',
    text: `Anh nhắn thêm bên FB, số +84${FAKE_PHONE_1.slice(1)}`,
    phoneVerified: true,
    labels: ['fanpage'],
  });

  assert.equal(stitchedWeb.personId, zaloProf.personId);
  assert.equal(stitchedFb.personId, zaloProf.personId);
  assert.deepEqual(
    stitch.getProfileByConv('zb_1').linkedConvs.map((c) => c.convId).sort(),
    ['fb:10099', 'web:vis_9', 'zb_1'],
  );
  assert.equal(stitch.getProfileByConv('web:vis_9').displayName, 'Anh Minh');
  assert.deepEqual(
    stitch.getProfileByConv('fb:10099').labels.map((l) => l.nhan).sort(),
    ['co-sdt', 'fanpage', 'hoi-cuoc'],
  );
  assert.equal(stitch.getRawPhoneForLead('web:vis_9'), FAKE_PHONE_1);
});

test('T1203: khâu nối chuyển toàn bộ person_links của hồ sơ nguồn và xóa hồ sơ tạm trong 1 transaction', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 't1203-tx-'));
  const dbPath = join(dir, 'tx.db');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const stitch = createIdentityStitch({ dbPath });
  t.after(() => stitch.close());

  const target = stitch.observeTurn({ convId: 'oa:101', channel: 'zalo-oa', text: `Số chị ${FAKE_PHONE_1}`, phoneVerified: true });
  const srcA = stitch.observeTurn({ convId: 'web:vis_a', channel: 'web-chat', text: 'Em xem cước' });
  stitch.observeTurn({ convId: 'web:vis_a', channel: 'web-chat', text: `Nhầm, số phụ ${FAKE_PHONE_2}`, phoneVerified: true });
  // Liên kết thêm một conv khác trỏ tới cùng personId của web:vis_a rồi hợp nhất sang target
  stitch.observeTurn({ convId: 'fb:202', channel: 'messenger', text: `Số cũ ${FAKE_PHONE_2}`, phoneVerified: true });
  assert.equal(stitch.getProfileByConv('fb:202').personId, srcA.personId);

  // Khi web:vis_a xác nhận lại SĐT chính trùng với target, cả web:vis_a và fb:202 phải theo về target
  const merged = stitch.observeTurn({ convId: 'web:vis_a', channel: 'web-chat', text: `Số chính của em là ${FAKE_PHONE_1}`, phoneVerified: true });
  assert.equal(merged.personId, target.personId);
  assert.equal(stitch.getProfileByConv('fb:202').personId, target.personId);

  const checkDb = new DatabaseSync(dbPath, { readOnly: true });
  const profileCount = checkDb.prepare('SELECT COUNT(*) AS n FROM person_profiles').get().n;
  const linkCount = checkDb.prepare('SELECT COUNT(*) AS n FROM person_links WHERE person_id = ?').get(target.personId).n;
  checkDb.close();
  assert.equal(profileCount, 1);
  assert.equal(linkCount, 3);
});

test('T1203: bỏ qua SĐT công ty và mã HS 8/10 số khi tách SĐT để không khâu nối nhầm khách', (t) => {
  const stitch = createIdentityStitch({ companyPhones: new Set([FAKE_PHONE_2]) });
  t.after(() => stitch.close());

  const p1 = stitch.observeTurn({
    convId: 'web:k1',
    channel: 'web-chat',
    text: `Gọi hotline công ty ${FAKE_PHONE_2} hỏi mã HS ${HS8} và ${HS10}`,
  });
  const p2 = stitch.observeTurn({
    convId: 'zb_k2',
    channel: 'zalo-bot',
    text: `Mình cũng vừa gọi ${FAKE_PHONE_2} hỏi ${HS8}`,
  });

  assert.notEqual(p1.personId, p2.personId);
  assert.equal(p1.hasPhone, false);
  assert.equal(p2.hasPhone, false);

  // Số công ty đứng trước, SĐT khách đứng sau → vẫn lấy đúng SĐT khách
  const p3 = stitch.observeTurn({
    convId: 'web:k3',
    channel: 'web-chat',
    text: `Hotline ${FAKE_PHONE_2} bận, gọi số em ${FAKE_PHONE_1}`,
  });
  assert.equal(p3.hasPhone, true);
  assert.equal(stitch.getRawPhoneForLead('web:k3'), FAKE_PHONE_1);
});

test('T1203: hợp nhất nhãn loại trùng theo tên và bảo vệ nguồn staff:* trước nhãn auto', (t) => {
  const stitch = createIdentityStitch();
  t.after(() => stitch.close());

  stitch.observeTurn({
    convId: 'zb_lbl',
    channel: 'zalo-bot',
    text: `SĐT ${FAKE_PHONE_1}`,
    phoneVerified: true,
    labels: [{ nhan: 'khach-vip', nguon: 'auto' }, { nhan: 'da-chot', nguon: 'staff:u1' }],
  });
  stitch.observeTurn({
    convId: 'web:vis_lbl',
    channel: 'web-chat',
    text: 'Hỏi hàng',
    labels: [
      { nhan: 'Khách VIP', nguon: 'staff:u9' },
      { nhan: 'da-chot', nguon: 'auto' },
      'khach-moi',
    ],
  });

  const merged = stitch.observeTurn({
    convId: 'web:vis_lbl',
    channel: 'web-chat',
    text: FAKE_PHONE_1,
    phoneVerified: true, // Đã xác thực mới hợp nhất nhãn đa kênh (ZALO-R2-03)
  });

  const byName = new Map(merged.labels.map((l) => [l.nhan, l]));
  assert.equal(byName.size, 3);
  assert.equal(byName.get('khach-vip').nguon, 'staff:u9');
  assert.equal(byName.get('da-chot').nguon, 'staff:u1');
  assert.equal(byName.get('khach-moi').nguon, 'auto');
});

test('T1203: hợp nhất interests tối đa 20 mục mới nhất không trùng, giữ tên đầu có nghĩa và gộp summary', (t) => {
  const clock = makeClock();
  const stitch = createIdentityStitch({ now: clock.now });
  t.after(() => stitch.close());

  const batch1 = Array.from({ length: 14 }, (_, i) => ({ mon: `Món A${i}`, hs: `841370${String(i).padStart(2, '0')}` }));
  stitch.observeTurn({ convId: 'zb_m1', channel: 'zalo-bot', text: `Số ${FAKE_PHONE_1}`, phoneVerified: true, interests: batch1 });
  stitch.updateSummary('zb_m1', `- Cần máy bơm công nghiệp\n- Tuyến Quảng Châu -> HN\n- Gọi ${FAKE_PHONE_1}`);
  clock.tick();

  const batch2 = [
    { mon: 'Món A0', hs: '84137000' }, // trùng với cũ
    ...Array.from({ length: 10 }, (_, i) => ({ mon: `Món B${i}`, hs: `850440${String(i).padStart(2, '0')}` })),
  ];
  stitch.observeTurn({
    convId: 'web:vis_m2',
    channel: 'web-chat',
    displayName: 'Anh Khoa',
    text: 'Cần báo giá gấp',
    interests: batch2,
  });
  stitch.updateSummary('web:vis_m2', `- Cần máy bơm công nghiệp\n- Hỏi thêm bộ biến đổi điện`);
  clock.tick();

  const merged = stitch.observeTurn({ convId: 'web:vis_m2', channel: 'web-chat', text: FAKE_PHONE_1, phoneVerified: true });
  assert.equal(merged.displayName, 'Anh Khoa'); // đích chưa có tên → bổ sung từ nguồn
  assert.equal(merged.interests.length, 20);
  const keys = merged.interests.map((x) => `${x.mon}|${x.hs}`);
  assert.equal(new Set(keys).size, 20);
  assert.match(merged.summary, /Cần máy bơm công nghiệp/);
  assert.match(merged.summary, /Hỏi thêm bộ biến đổi điện/);
  assert.equal(merged.summary.includes(FAKE_PHONE_1), false);
  // Không lặp dòng trùng "Cần máy bơm công nghiệp"
  assert.equal(merged.summary.split('\n').filter((l) => l.includes('Cần máy bơm công nghiệp')).length, 1);
});

test('T1203: đọc hợp nhất sẵn từ store.customers khi truyền store vào createIdentityStitch', (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const clock = makeClock();

  store.customers.upsert('zb_store_1', {
    chat_id: 'zb_store_1',
    display_name: 'Chị Ngọc',
    phone: FAKE_PHONE_1,
    labels: [{ nhan: 'da-bao-gia', nguon: 'staff:u2', at: clock.now().toISOString() }],
    interests: [{ mon: 'tủ điều khiển', hs: '85371099', at: clock.now().toISOString() }],
    turns: 3,
  }, clock.now().toISOString());

  const stitch = createIdentityStitch({ store, now: clock.now });
  t.after(() => stitch.close());

  const p1 = stitch.observeTurn({ convId: 'zb_store_1', channel: 'zalo-bot', text: 'cho em xem lại bảng giá', phoneVerified: true });
  assert.equal(p1.displayName, 'Chị Ngọc');
  assert.equal(p1.hasPhone, true);
  assert.equal(p1.labels.some((l) => l.nhan === 'da-bao-gia' && l.nguon === 'staff:u2'), true);

  clock.tick();
  const p2 = stitch.observeTurn({ convId: 'web:vis_store', channel: 'web-chat', text: `Số chị ${FAKE_PHONE_1}`, phoneVerified: true });
  assert.equal(p2.personId, p1.personId);
  assert.equal(p2.interests.some((i) => i.mon === 'tủ điều khiển'), true);
});

test('ZALO-R2-03: WebChat chưa xác thực KHÔNG chiếm dụng hay đặt chỗ trước person_id nạn nhân; chỉ gộp sau verifyPhone', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'r203-stitch-'));
  const legacyDbPath = join(dir, 'legacy.db');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  // 1. Tương thích DB cũ chưa có cột lead_phone
  const rawLegacy = new DatabaseSync(legacyDbPath);
  rawLegacy.exec(`
    CREATE TABLE person_profiles (
      person_id TEXT PRIMARY KEY, phone TEXT UNIQUE, display_name TEXT, summary TEXT,
      labels_json TEXT NOT NULL DEFAULT '[]', interests_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE person_links (conv_id TEXT PRIMARY KEY, person_id TEXT NOT NULL, channel TEXT NOT NULL, linked_at TEXT NOT NULL);
    INSERT INTO person_profiles VALUES ('p_old', '${FAKE_PHONE_1}', 'Khách Cũ', NULL, '[]', '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
    INSERT INTO person_links VALUES ('zb_legacy', 'p_old', 'zalo-bot', '2026-01-01T00:00:00.000Z');
  `);
  rawLegacy.close();

  const stitch = createIdentityStitch({ dbPath: legacyDbPath, companyPhones: new Set(['0972433318']) });
  t.after(() => stitch.close());

  // 2. Post-hijacking: WebChat chưa xác thực gửi trùng SĐT nạn nhân -> KHÔNG được gộp vào p_old
  stitch.updateSummary('zb_legacy', '- Bí mật đơn hàng của khách cũ');
  const attackerAfter = stitch.observeTurn({
    convId: 'web:attacker_after',
    channel: 'web-chat',
    text: `Số em ${FAKE_PHONE_1}`,
    phoneVerified: false,
  });
  assert.notEqual(attackerAfter.personId, 'p_old');
  assert.equal(attackerAfter.phoneVerified, false);
  assert.equal(attackerAfter.summary, null);
  assert.equal(stitch.getRawPhoneForLead('web:attacker_after'), FAKE_PHONE_1);
  assert.deepEqual(stitch.getProfileByConv('zb_legacy').linkedConvs.map((c) => c.convId), ['zb_legacy']);

  // 3. Pre-hijacking: Kẻ tấn công đăng ký trước SĐT nạn nhân trên WebChat -> nạn nhân chat Zalo sau KHÔNG bị dính vào phiên attacker
  const attackerBefore = stitch.observeTurn({
    convId: 'web:attacker_before',
    channel: 'web-chat',
    text: `Đặt chỗ trước ${FAKE_PHONE_2}`,
  });
  const attacker2 = stitch.observeTurn({
    convId: 'web:attacker_2',
    channel: 'web-chat',
    text: `Gửi trùng luôn ${FAKE_PHONE_2}`,
  });
  assert.notEqual(attackerBefore.personId, attacker2.personId);

  const victim2 = stitch.observeTurn({
    convId: 'zb_victim_2',
    channel: 'zalo-bot',
    displayName: 'Nạn Nhân 2',
    text: `Số thật ${FAKE_PHONE_2}`,
    phoneVerified: true,
  });
  assert.notEqual(victim2.personId, attackerBefore.personId);
  assert.notEqual(victim2.personId, attacker2.personId);
  assert.equal(victim2.phoneVerified, true);

  // 4. verifyPhone hợp lệ mới thực hiện khâu nối; SĐT công ty bị từ chối
  assert.equal(stitch.verifyPhone('web:attacker_before'), null, 'ZALO-R3-07 #3: không truyền rawPhone phải trả null');
  assert.equal(stitch.verifyPhone('web:attacker_before', '0972433318'), null);
  assert.equal(stitch.verifyPhone('web:attacker_before', 'khong-phai-sdt', { allowStoredLead: true }), null);
  const verified = stitch.verifyPhone('web:attacker_before', FAKE_PHONE_2);
  assert.equal(verified.personId, victim2.personId);
  assert.equal(verified.phoneVerified, true);
  assert.deepEqual(stitch.getProfileByConv('zb_victim_2').linkedConvs.map((c) => c.convId).sort(), ['web:attacker_before', 'zb_victim_2']);

  // allowStoredLead: true cho phép xác thực lead_phone khi được bật tường minh
  stitch.observeTurn({ convId: 'web:lead_optin', channel: 'web-chat', text: `Số chị ${FAKE_PHONE_1}`, phoneVerified: false });
  const opted = stitch.verifyPhone('web:lead_optin', null, { allowStoredLead: true });
  assert.equal(opted.phoneVerified, true);
  assert.equal(opted.personId, 'p_old');
});

test('T1203: updateSummary che SĐT, cập nhật updated_at và trả null cho conv chưa có', (t) => {
  const clock = makeClock('2026-12-03T01:00:00.000Z');
  const stitch = createIdentityStitch({ now: clock.now });
  t.after(() => stitch.close());

  assert.equal(stitch.updateSummary('khong-co', 'tóm tắt'), null);
  stitch.observeTurn({ convId: 'zb_sum', channel: 'zalo-bot', text: 'hỏi máy bơm' });
  clock.tick(120_000);

  const updated = stitch.updateSummary('zb_sum', `Khách hẹn gọi ${FAKE_PHONE_1} lúc 14h`);
  assert.ok(updated);
  assert.equal(updated.summary.includes(FAKE_PHONE_1), false);
  assert.match(updated.summary, /\*\*\*/);
});

test('T1203: memory-summary shouldSummarize kiểm ngưỡng maxRecentTurns và rỗng khi không có tin cũ đáng tóm tắt', () => {
  const ms = createMemorySummary({ maxRecentTurns: 12, maxBullets: 8 });
  assert.equal(ms.shouldSummarize([]), false);
  assert.equal(ms.shouldSummarize(Array.from({ length: 12 }, (_, i) => ({ speaker: 'khach', text: `tin ${i}` }))), false);
  assert.equal(ms.shouldSummarize(Array.from({ length: 13 }, (_, i) => ({ speaker: 'khach', text: `tin ${i}` }))), true);

  const chitChatOnly = [
    { speaker: 'khach', text: 'Xin chào' },
    { speaker: 'bot', text: 'Chào anh/chị ạ' },
    { speaker: 'khach', text: 'ok ạ' },
    ...Array.from({ length: 12 }, (_, i) => ({ speaker: 'khach', text: `câu gần ${i}` })),
  ];
  assert.equal(ms.buildEpisodicSummary(chitChatOnly), '');
});

test('T1203: memory-summary rút trích đúng tin cũ (mặt hàng, HS 8 số, cân nặng/thể tích, tuyến, yêu cầu) và bỏ qua 12 tin gần', () => {
  const ms = createMemorySummary({ maxRecentTurns: 12, maxBullets: 8 });
  const msgs = [
    { speaker: 'khach', text: `Em cần nhập khẩu máy bơm ly tâm công suất 2kW, mã ${HS8}` },
    { speaker: 'khach', text: 'Lô khoảng 500kg (1.8 CBM) đi từ Quảng Châu về Hà Nội' },
    { speaker: 'khach', text: 'Nhờ bên mình báo giá cước và làm ủy thác trọn gói nhé' },
    ...Array.from({ length: 12 }, (_, i) => ({ speaker: 'khach', text: `Hỏi thêm đèn pin 85131090 lượt ${i}` })),
  ];

  const summary = ms.buildEpisodicSummary(msgs);
  assert.ok(summary.length > 0);
  assert.match(summary, /84137090/);
  assert.match(summary, /500\s*kg/i);
  assert.match(summary, /1\.8\s*CBM/i);
  assert.match(summary, /Quảng Châu.*Hà Nội/i);
  assert.match(summary, /báo giá|ủy thác/i);
  assert.equal(summary.includes('85131090'), false);
});

test('T1203: memory-summary khử trùng với prevSummary, giữ trần maxBullets (8) và <= 800 ký tự', () => {
  const ms = createMemorySummary({ maxRecentTurns: 4, maxBullets: 8 });
  const prev = '- Mã HS từng nhắc: 84137090\n- Tuyến: Quảng Châu → Hà Nội';
  const oldMsgs = [
    { speaker: 'khach', text: `Hỏi lại mã ${HS8} từ Quảng Châu về Hà Nội` },
    { speaker: 'khach', text: 'Hàng 200kg cần báo giá nhanh' },
    ...Array.from({ length: 10 }, (_, i) => ({ speaker: 'khach', text: `Cần nhập khẩu thiết bị tự động hóa công nghiệp loại đặc biệt số ${i} kèm chứng từ CO form E rất chi tiết cho nhà máy tại khu công nghiệp phía Bắc với khối lượng ${(i + 1) * 100}kg` })),
  ];
  const recent = Array.from({ length: 4 }, (_, i) => ({ speaker: 'khach', text: `gần ${i}` }));
  const summary = ms.buildEpisodicSummary([...oldMsgs, ...recent], prev);
  const lines = summary.split('\n').filter(Boolean);

  assert.ok(lines.length <= 8, `số dòng vượt trần: ${lines.length}`);
  assert.ok(summary.length <= 800, `độ dài vượt 800: ${summary.length}`);
  assert.equal(lines.filter((l) => l.includes('84137090')).length, 1);
});

test('T1203: memory-summary che tuyệt đối SĐT và bí mật theo Điều IX nhưng giữ nguyên mã HS 8 số', () => {
  const ms = createMemorySummary({ maxRecentTurns: 2, maxBullets: 8 });
  const msgs = [
    { speaker: 'khach', text: `Cần nhập máy nén khí mã ${HS8}, gọi ${FAKE_PHONE_1} hoặc +84 ${FAKE_PHONE_2.slice(1)}` },
    { speaker: 'khach', text: 'Gửi nhầm Bearer abcDEF123456789012345678901234567890 và bot123456:AAbbCC-dd và sk-secretKey1234567890' },
    { speaker: 'khach', text: 'tin gần 1' },
    { speaker: 'bot', text: 'tin gần 2' },
  ];

  const summary = ms.buildEpisodicSummary(msgs);
  assert.equal(summary.includes(FAKE_PHONE_1), false);
  assert.equal(summary.includes(FAKE_PHONE_2), false);
  assert.equal(summary.includes('abcDEF1234567890'), false);
  assert.equal(summary.includes('AAbbCC-dd'), false);
  assert.equal(summary.includes('secretKey1234567890'), false);
  assert.equal(findLeak(summary), null);
  assert.match(summary, /84137090/);
});
