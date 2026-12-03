// Kiểm thử T1201: Bộ gom tin rời rạc core/debounce.js (TDD đỏ-trước).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDebouncer, mergeUpdates, isImmediateUpdate } from '../../core/debounce.js';

function fakeTimers() {
  let nextId = 1;
  const active = new Map();
  const cleared = [];
  const scheduled = [];

  const setTimer = (fn, ms) => {
    const id = nextId++;
    const entry = { id, fn, ms };
    active.set(id, entry);
    scheduled.push({ id, ms });
    return id;
  };
  const clearTimer = (id) => {
    if (active.has(id)) {
      active.delete(id);
      cleared.push(id);
    }
  };
  const fire = (id) => {
    const entry = active.get(id);
    if (!entry) return false;
    active.delete(id);
    entry.fn();
    return true;
  };
  const fireNext = () => {
    const first = active.keys().next().value;
    return first != null ? fire(first) : false;
  };

  return { setTimer, clearTimer, fire, fireNext, active, cleared, scheduled };
}

const mkUpd = (over = {}) => ({
  updateKey: 'k1',
  event: 'message.text.received',
  chatId: 'c1',
  userId: 'u1',
  userName: 'Khách A',
  chatType: 'PRIVATE',
  text: 'tin mẫu',
  photoUrl: null,
  caption: null,
  messageId: null,
  isEcho: false,
  ...over,
});

test('T1201: hợp đồng createDebouncer ban đầu pendingCount === 0', () => {
  const d = createDebouncer();
  assert.equal(typeof d.push, 'function');
  assert.equal(typeof d.flushAll, 'function');
  assert.equal(typeof d.pendingCount, 'function');
  assert.equal(d.pendingCount(), 0);
});

test('T1201: gom 3 tin chữ rời rạc trong cửa sổ 3.5s, đặt lại hẹn giờ mỗi lần tin mới đến', () => {
  const t = fakeTimers();
  const d = createDebouncer({ windowMs: 3500, maxBatch: 8, setTimer: t.setTimer, clearTimer: t.clearTimer });
  const flushed = [];

  d.push('c1', mkUpd({ updateKey: 'k1', text: 'Cho em hỏi' }), (u) => flushed.push(u));
  assert.equal(d.pendingCount(), 1);
  assert.equal(t.scheduled.length, 1);
  assert.equal(t.scheduled[0].ms, 3500);

  d.push('c1', mkUpd({ updateKey: 'k2', text: 'máy bơm nước' }), (u) => flushed.push(u));
  assert.equal(t.cleared.length, 1);
  assert.equal(t.scheduled.length, 2);

  d.push('c1', mkUpd({ updateKey: 'k3', text: 'công suất 2kW' }), (u) => flushed.push(u));
  assert.equal(t.cleared.length, 2);
  assert.equal(flushed.length, 0);
  assert.equal(t.active.size, 1);

  t.fireNext();
  assert.equal(flushed.length, 1);
  assert.equal(d.pendingCount(), 0);
  assert.equal(flushed[0].text, 'Cho em hỏi\nmáy bơm nước\ncông suất 2kW');
  assert.deepEqual(flushed[0].mergedKeys, ['k1', 'k2', 'k3']);
  assert.deepEqual(flushed[0].photoUrls, []);
  assert.equal(flushed[0].photoUrl, null);
});

test('T1201: cô lập hàng đợi giữa hai convId khác nhau', () => {
  const t = fakeTimers();
  const d = createDebouncer({ windowMs: 3500, setTimer: t.setTimer, clearTimer: t.clearTimer });
  const flushed = [];

  d.push('c1', mkUpd({ updateKey: 'a1', chatId: 'c1', text: 'khách 1' }), (u) => flushed.push(u));
  d.push('c2', mkUpd({ updateKey: 'b1', chatId: 'c2', text: 'khách 2' }), (u) => flushed.push(u));
  assert.equal(d.pendingCount(), 2);

  t.fire(1);
  assert.equal(flushed.length, 1);
  assert.equal(flushed[0].chatId, 'c1');
  assert.equal(d.pendingCount(), 1);

  t.fire(2);
  assert.equal(flushed.length, 2);
  assert.equal(flushed[1].chatId, 'c2');
  assert.equal(d.pendingCount(), 0);
});

test('T1201: chạm ngưỡng maxBatch lập tức xả không đợi hết hẹn giờ', () => {
  const t = fakeTimers();
  const d = createDebouncer({ windowMs: 4000, maxBatch: 3, setTimer: t.setTimer, clearTimer: t.clearTimer });
  const flushed = [];

  d.push('c1', mkUpd({ updateKey: 'k1', text: 'mảnh 1' }), (u) => flushed.push(u));
  d.push('c1', mkUpd({ updateKey: 'k2', text: 'mảnh 2' }), (u) => flushed.push(u));
  assert.equal(flushed.length, 0);

  d.push('c1', mkUpd({ updateKey: 'k3', text: 'mảnh 3' }), (u) => flushed.push(u));
  assert.equal(flushed.length, 1);
  assert.equal(flushed[0].text, 'mảnh 1\nmảnh 2\nmảnh 3');
  assert.deepEqual(flushed[0].mergedKeys, ['k1', 'k2', 'k3']);
  assert.equal(d.pendingCount(), 0);
  assert.equal(t.active.size, 0);
});

test('T1201: mergeUpdates gộp text, caption và lọc trùng photoUrls đúng thứ tự', () => {
  const merged = mergeUpdates([
    mkUpd({
      updateKey: 'p1',
      event: 'message.photo.received',
      text: null,
      photoUrl: 'https://img.example.test/a.jpg',
      caption: 'mặt trước',
    }),
    mkUpd({
      updateKey: 'p2',
      event: 'message.photo.received',
      text: null,
      photoUrl: 'https://img.example.test/a.jpg',
      caption: '   ',
    }),
    mkUpd({
      updateKey: 'p3',
      event: 'message.photo.received',
      text: null,
      photoUrl: 'https://img.example.test/b.jpg',
      caption: 'tem nhãn',
    }),
    mkUpd({
      updateKey: 't1',
      event: 'message.text.received',
      text: 'cho xin mã HS',
      photoUrl: null,
      caption: null,
    }),
  ]);

  assert.equal(merged.photoUrl, 'https://img.example.test/a.jpg');
  assert.deepEqual(merged.photoUrls, [
    'https://img.example.test/a.jpg',
    'https://img.example.test/b.jpg',
  ]);
  assert.equal(merged.caption, 'mặt trước\ntem nhãn');
  assert.equal(merged.text, 'cho xin mã HS');
  assert.deepEqual(merged.mergedKeys, ['p1', 'p2', 'p3', 't1']);
  assert.equal(merged.chatId, 'c1');
  assert.equal(merged.userId, 'u1');
  assert.equal(merged.userName, 'Khách A');
  assert.equal(merged.chatType, 'PRIVATE');
});

test('T1201: windowMs <= 0 chạy ngay lập tức (0 ms) và xả tin đang đợi nếu có', () => {
  const t = fakeTimers();
  const d = createDebouncer({ windowMs: 0, setTimer: t.setTimer, clearTimer: t.clearTimer });
  const flushed = [];

  d.push('c1', mkUpd({ updateKey: 'k1', text: 'tin một' }), (u) => flushed.push(u));
  assert.equal(flushed.length, 1);
  assert.equal(flushed[0].text, 'tin một');
  assert.equal(t.scheduled.length, 0);
  assert.equal(d.pendingCount(), 0);
});

test('T1201: lệnh nhân viên bắt đầu bằng "/" xả tin đang đợi trước rồi chạy ngay 0 ms', () => {
  const t = fakeTimers();
  const d = createDebouncer({ windowMs: 3500, setTimer: t.setTimer, clearTimer: t.clearTimer });
  const flushed = [];

  d.push('c1', mkUpd({ updateKey: 'k1', text: 'khách hỏi' }), (u) => flushed.push(u));
  d.push('c1', mkUpd({ updateKey: 'k2', text: 'thêm chi tiết' }), (u) => flushed.push(u));
  assert.equal(d.pendingCount(), 1);

  for (const cmd of ['/nhan P1', '/tl P1 chào anh', '/tra-bot P1', '/chan P1']) {
    const key = `cmd-${cmd}`;
    d.push('c1', mkUpd({ updateKey: key, text: cmd }), (u) => flushed.push(u));
  }

  assert.equal(flushed.length, 5);
  assert.equal(flushed[0].text, 'khách hỏi\nthêm chi tiết');
  assert.deepEqual(flushed[0].mergedKeys, ['k1', 'k2']);
  assert.equal(flushed[1].text, '/nhan P1');
  assert.equal(flushed[2].text, '/tl P1 chào anh');
  assert.equal(flushed[3].text, '/tra-bot P1');
  assert.equal(flushed[4].text, '/chan P1');
  assert.equal(d.pendingCount(), 0);
  assert.equal(t.active.size, 0);
});

test('T1201: phím tắt 1 chữ số 0-9 trần không ảnh chạy ngay; có ảnh hoặc nhiều chữ số thì vẫn gom', () => {
  const t = fakeTimers();
  const d = createDebouncer({ windowMs: 3500, setTimer: t.setTimer, clearTimer: t.clearTimer });
  const flushed = [];

  assert.equal(isImmediateUpdate(mkUpd({ text: '0' })), true);
  assert.equal(isImmediateUpdate(mkUpd({ text: ' 9 ' })), true);
  assert.equal(isImmediateUpdate(mkUpd({ text: '1', photoUrl: 'https://img.example.test/1.jpg' })), false);
  assert.equal(isImmediateUpdate(mkUpd({ text: '10' })), false);
  assert.equal(isImmediateUpdate(mkUpd({ text: '8413' })), false);
  assert.equal(isImmediateUpdate(mkUpd({ text: '1 cái' })), false);

  d.push('c1', mkUpd({ updateKey: 'k1', text: 'đợi chữ' }), (u) => flushed.push(u));
  d.push('c1', mkUpd({ updateKey: 'k2', text: '2' }), (u) => flushed.push(u));
  assert.equal(flushed.length, 2);
  assert.equal(flushed[0].text, 'đợi chữ');
  assert.equal(flushed[1].text, '2');

  d.push('c2', mkUpd({ updateKey: 'k3', chatId: 'c2', text: '1', photoUrl: 'https://img.example.test/1.jpg' }), (u) => flushed.push(u));
  assert.equal(d.pendingCount(), 1);
  d.push('c3', mkUpd({ updateKey: 'k4', chatId: 'c3', text: '12' }), (u) => flushed.push(u));
  assert.equal(d.pendingCount(), 2);
});

test('T1201: sự kiện echo nhân viên gõ tay (isEcho === true) xả buffer trước rồi chạy ngay', () => {
  const t = fakeTimers();
  const d = createDebouncer({ windowMs: 3500, setTimer: t.setTimer, clearTimer: t.clearTimer });
  const flushed = [];

  d.push('c1', mkUpd({ updateKey: 'k1', text: 'khách hỏi' }), (u) => flushed.push(u));
  d.push('c1', mkUpd({
    updateKey: 'echo-1',
    event: 'message.echo',
    text: 'Chào anh, nhân viên hỗ trợ ngay',
    isEcho: true,
  }), (u) => flushed.push(u));

  assert.equal(flushed.length, 2);
  assert.equal(flushed[0].text, 'khách hỏi');
  assert.equal(flushed[1].isEcho, true);
  assert.equal(flushed[1].text, 'Chào anh, nhân viên hỗ trợ ngay');
  assert.equal(d.pendingCount(), 0);
  assert.equal(t.active.size, 0);
});

test('T1201: flushAll xả toàn bộ cuộc trò chuyện đang đợi và dọn hẹn giờ', () => {
  const t = fakeTimers();
  const d = createDebouncer({ windowMs: 3500, setTimer: t.setTimer, clearTimer: t.clearTimer });
  const flushed = [];

  d.push('c1', mkUpd({ updateKey: 'k1', chatId: 'c1', text: 'tin 1' }), (u) => flushed.push(u));
  d.push('c2', mkUpd({ updateKey: 'k2', chatId: 'c2', text: 'tin 2' }), (u) => flushed.push(u));
  assert.equal(d.pendingCount(), 2);

  d.flushAll();
  assert.equal(flushed.length, 2);
  assert.equal(d.pendingCount(), 0);
  assert.equal(t.active.size, 0);
});

test('T1201: mergeUpdates phòng thủ mảng rỗng / cập nhật rỗng và giữ đúng metadata hợp lệ', () => {
  assert.equal(mergeUpdates([]), null);
  assert.equal(mergeUpdates(null), null);
  assert.equal(mergeUpdates([null, undefined]), null);

  const m = mergeUpdates([
    mkUpd({ updateKey: 'u1', userName: null, text: '   ' }),
    mkUpd({ updateKey: 'u2', userName: 'Chị Lan', text: 'Hàng may mặc' }),
  ]);
  assert.equal(m.userName, 'Chị Lan');
  assert.equal(m.text, 'Hàng may mặc');
  assert.deepEqual(m.mergedKeys, ['u1', 'u2']);
});

test('T1201: tương thích callback async khi tin tức thì xả nối tiếp tin đang đợi', async () => {
  const t = fakeTimers();
  const d = createDebouncer({ windowMs: 3500, setTimer: t.setTimer, clearTimer: t.clearTimer });
  const order = [];

  d.push('c1', mkUpd({ updateKey: 'k1', text: 'đợi 1' }), async (u) => {
    await new Promise((r) => setTimeout(r, 15));
    order.push(`flush:${u.text}`);
  });
  await d.push('c1', mkUpd({ updateKey: 'k2', text: '0' }), async (u) => {
    order.push(`immediate:${u.text}`);
  });

  assert.deepEqual(order, ['flush:đợi 1', 'immediate:0']);
});

test('T1201: Điều VI & Điều I — core/debounce.js < 150 dòng, không gửi tin trực tiếp', () => {
  const src = readFileSync(join(process.cwd(), 'core/debounce.js'), 'utf8');
  const lines = (src.match(/\n/g) || []).length;
  assert.ok(lines < 150, `core/debounce.js đang ${lines} dòng (phải < 150)`);
  assert.equal(/\.sendText\(/.test(src), false, 'không được gọi .sendText(');
  assert.equal(/core\/gate/.test(src), false, 'không được phụ thuộc core/gate');
});
