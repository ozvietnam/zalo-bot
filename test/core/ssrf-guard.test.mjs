// Kiểm thử Spec 017 ZALO-R2-04 & ZALO-R2-08 #4: IPv6 hextet, IPv4 reserved, FQDN dấu chấm cuối, DNS Rebinding TOCTOU & resolveClientIp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  isPrivateIpv4Octets,
  isPrivateOrReservedIp,
  parseIpv6Hextets,
  pinnedDownloadBuffer,
  pinnedDownloadMedia,
  readCappedResponse,
  validateExternalMediaUrl,
} from '../../core/ssrf-guard.js';
import { resolveClientIp } from '../../core/webchat-security.js';
import { createVision } from '../../packs/hs/vision.js';

function mockHttpsRequest({ statusCode = 200, headers = { 'content-type': 'image/png' }, chunks = [Buffer.from([1, 2, 3])], remoteAddress = '93.184.216.34', lookupEmitAddr = null, capture = {} } = {}) {
  return {
    request(opts, cb) {
      capture.opts = opts;
      capture.destroyed = false;
      const req = new EventEmitter();
      req.destroy = (err) => {
        capture.destroyed = true;
        if (err) queueMicrotask(() => req.emit('error', err));
      };
      req.setTimeout = (_ms, onTimeout) => { capture.onTimeout = onTimeout; };
      req.end = () => {
        queueMicrotask(() => {
          const sock = new EventEmitter();
          sock.remoteAddress = remoteAddress;
          req.emit('socket', sock);
          if (lookupEmitAddr) sock.emit('lookup', null, lookupEmitAddr);
          sock.emit('connect');
          if (capture.destroyed) return;
          const res = new EventEmitter();
          res.statusCode = statusCode;
          res.headers = headers;
          res.resume = () => {};
          res.destroy = () => { capture.resDestroyed = true; };
          cb(res);
          for (const c of chunks) {
            if (capture.destroyed || capture.resDestroyed) return;
            res.emit('data', c);
          }
          if (!capture.destroyed && !capture.resDestroyed) res.emit('end');
        });
      };
      return req;
    },
  };
}

test('ZALO-R2-04: chặn IPv4 nội bộ/reserved (gồm 192.0.0.0/24 & 198.18.0.0/15) nhưng giữ IP công cộng test', () => {
  for (const ip of ['0.0.0.1', '10.0.0.1', '127.0.0.1', '169.254.169.254', '172.16.0.1', '192.168.1.1', '100.64.0.1', '192.0.0.1', '198.18.0.1', '198.19.255.254', '224.0.0.1', '240.0.0.1']) {
    assert.equal(isPrivateOrReservedIp(ip), true, `phải chặn IPv4 ${ip}`);
  }
  for (const pub of ['1.1.1.1', '8.8.8.8', '93.184.216.34', '192.0.1.1', '198.20.0.1', '198.51.100.7', '203.0.113.99']) {
    assert.equal(isPrivateOrReservedIp(pub), false, `không được chặn nhầm IP công cộng ${pub}`);
  }
  assert.equal(isPrivateIpv4Octets([198, 18, 0, 5]), true);
  assert.equal(isPrivateIpv4Octets([198, 51, 100, 7]), false);
});

test('ZALO-R2-04: parser IPv6 8 hextet chặn ::127.0.0.1, dạng chưa rút gọn, NAT64, 6to4, Teredo, Doc, Discard, ULA, link-local, multicast', () => {
  assert.deepEqual(parseIpv6Hextets('::127.0.0.1'), [0, 0, 0, 0, 0, 0, 0x7f00, 1]);
  assert.deepEqual(parseIpv6Hextets('0:0:0:0:0:ffff:7f00:1'), [0, 0, 0, 0, 0, 0xffff, 0x7f00, 1]);

  const blockedV6 = [
    '::', '::1', '[::1]', '::1%lo0',
    '[::127.0.0.1]', '::127.0.0.1', '::10.0.0.1',
    '0:0:0:0:0:ffff:127.0.0.1', '0000:0000:0000:0000:0000:ffff:7f00:0001', '::ffff:198.18.0.1', '::ffff:192.0.0.1',
    '64:ff9b::127.0.0.1', '64:ff9b::8.8.8.8', '64:ff9b:1::1',
    '2002::1', '2002:7f00:0001::',
    '2001::1', '2001:0:4136:e378:8000:63bf:3fff:fdd2',
    '2001:db8::1', '2001:0db8:85a3::8a2e:370:7334',
    '100::1', 'fc00::1', 'fd12:3456:789a::1',
    'fe80::1', 'febf::1', 'fec0::1', 'feff::1',
    'ff02::1', 'ff00::1',
    'not-an-ip', '',
  ];
  for (const ip of blockedV6) {
    assert.equal(isPrivateOrReservedIp(ip), true, `phải chặn IPv6/invalid ${ip}`);
  }
  for (const pubV6 of ['2606:4700:4700::1111', '2001:4860:4860::8888', '2400:cb00:2048:1::c629:d7a2', '::ffff:8.8.8.8']) {
    assert.equal(isPrivateOrReservedIp(pubV6), false, `không được chặn nhầm IPv6 công cộng ${pubV6}`);
  }
});

test('ZALO-R2-04: validateExternalMediaUrl chuẩn hóa bỏ dấu chấm cuối FQDN & kiểm toàn bộ IP DNS', async () => {
  for (const u of [
    'https://localhost./img.png',
    'https://sub.localhost../img.png',
    'https://printer.local./img.png',
    'https://api.internal./img.png',
    'https://127.0.0.1.nip.io./img.png',
    'https://gw.localdomain./img.png',
    'https://metadata.google.internal./computeMetadata/v1/',
    'https://127.0.0.1./img.png',
    'https://[::127.0.0.1]/img.png',
    'https://[0:0:0:0:0:ffff:127.0.0.1]/img.png',
    'https://[64:ff9b::127.0.0.1]/img.png',
    'https://[2002:7f00:1::]/img.png',
  ]) {
    const r = await validateExternalMediaUrl(u);
    assert.equal(r.ok, false, `phải chặn URL: ${u}`);
  }

  const okTrail = await validateExternalMediaUrl('https://cdn.example.com./a.png');
  assert.equal(okTrail.ok, true);
  assert.equal(okTrail.host, 'cdn.example.com');

  const mixedDns = await validateExternalMediaUrl('https://cdn.example.com/a.png', {
    resolveDns: true,
    lookupFn: async () => [{ address: '93.184.216.34', family: 4 }, { address: '198.18.0.5', family: 4 }],
  });
  assert.deepEqual(mixedDns, { ok: false, reason: 'dns-private-ip' });

  const failDns = await validateExternalMediaUrl('https://nxdomain.example/a.png', {
    resolveDns: true,
    lookupFn: async () => { throw new Error('ENOTFOUND'); },
  });
  assert.deepEqual(failDns, { ok: false, reason: 'dns-failed' });
});

test('ZALO-R2-04: pinnedDownloadMedia ghim đúng IP đã kiểm định, chặn TOCTOU DNS Rebinding, 3xx, quá cỡ & socket IP nội bộ', async () => {
  let dnsCalls = 0;
  const rebindingLookup = async () => {
    dnsCalls++;
    return dnsCalls === 1 ? [{ address: '93.184.216.34', family: 4 }] : [{ address: '127.0.0.1', family: 4 }];
  };
  const cap = {};
  const httpsMod = mockHttpsRequest({ capture: cap });
  const img = await pinnedDownloadMedia('https://rebind.example./photo.png?v=1', { lookupFn: rebindingLookup, httpsModule: httpsMod });
  assert.equal(dnsCalls, 1, 'chỉ được phân giải DNS đúng 1 lần');
  assert.equal(img.mime, 'image/png');
  assert.equal(img.data, Buffer.from([1, 2, 3]).toString('base64'));
  assert.equal(cap.opts.hostname, 'rebind.example');
  assert.equal(cap.opts.servername, 'rebind.example');
  assert.equal(cap.opts.headers.Host, 'rebind.example');
  assert.equal(cap.opts.path, '/photo.png?v=1');

  await new Promise((resolve) => cap.opts.lookup('rebind.example', { all: true }, (err, list) => {
    assert.equal(err, null);
    assert.deepEqual(list, [{ address: '93.184.216.34', family: 4 }]);
    resolve();
  }));
  await new Promise((resolve) => cap.opts.lookup('rebind.example', (err, addr, fam) => {
    assert.equal(err, null);
    assert.equal(addr, '93.184.216.34');
    assert.equal(fam, 4);
    resolve();
  }));
  assert.equal(dnsCalls, 1, 'pinned lookup không được gọi lại lookupFn lần 2');

  await assert.rejects(
    pinnedDownloadMedia('https://cdn.example/a.png', {
      lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
      httpsModule: mockHttpsRequest({ remoteAddress: '127.0.0.1' }),
    }),
    /socket-private-ip/,
  );
  await assert.rejects(
    pinnedDownloadMedia('https://cdn.example/a.png', {
      lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
      httpsModule: mockHttpsRequest({ statusCode: 302 }),
    }),
    /redirect/,
  );
  await assert.rejects(
    pinnedDownloadMedia('https://cdn.example/a.png', {
      lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
      httpsModule: mockHttpsRequest({ chunks: [Buffer.alloc(100)] }),
      maxBytes: 50,
    }),
    /quá lớn/,
  );

  // createVision dùng pinnedDownloadMedia khi fetchImpl === fetch (không gọi mạng ngoài nếu DNS trả IP nội bộ)
  let visionDns = 0;
  const vision = createVision({
    apiKey: 'fake-key',
    lookupFn: async () => { visionDns++; return [{ address: '169.254.169.254', family: 4 }]; },
  });
  await assert.rejects(vision.readSpecs('https://rebind-meta.example/a.png'), /không hợp lệ/);
  assert.equal(visionDns, 1);
});

test('ZALO-R2-08 #4: resolveClientIp nhánh fallback chỉ nhận xffList hợp lệ theo isIP()', () => {
  assert.equal(
    resolveClientIp({ headers: { 'x-forwarded-for': 'not-an-ip, bogus-host' }, socket: { remoteAddress: '127.0.0.1' } }),
    '127.0.0.1',
  );
  assert.equal(
    resolveClientIp({ headers: { 'x-forwarded-for': 'not-an-ip, 10.0.0.5' }, socket: { remoteAddress: '127.0.0.1' } }),
    '10.0.0.5',
  );
  assert.equal(
    resolveClientIp({ headers: { 'x-forwarded-for': '9.9.9.9, 198.51.100.7' }, socket: { remoteAddress: '127.0.0.1' } }),
    '198.51.100.7',
  );
});

test('ZALO-R3-07 #1 & ZALO-R3-01: chặn rebinding .sslip.io/.xip.io/.localtest.me/.lvh.me, agent: false, tổng deadline & pinnedDownloadBuffer', async (t) => {
  for (const bad of [
    'https://127.0.0.1.sslip.io/a.png',
    'https://sslip.io/a.png',
    'https://10.0.0.1.xip.io./a.png',
    'https://sub.localtest.me/a.png',
    'https://localtest.me/a.png',
    'https://app.lvh.me/a.png',
    'https://lvh.me/a.png',
  ]) {
    assert.deepEqual(await validateExternalMediaUrl(bad), { ok: false, reason: 'blocked-host' }, bad);
  }
  for (const good of ['https://notsslip.io/a.png', 'https://my-lvh.me/a.png', 'https://img.vietqr.io/a.png']) {
    assert.equal((await validateExternalMediaUrl(good)).ok, true, good);
  }

  const cap = {};
  const bufRes = await pinnedDownloadBuffer('https://cdn.example/a.bin', {
    lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
    httpsModule: mockHttpsRequest({ headers: {}, chunks: [Buffer.from('ok')], capture: cap }),
  });
  assert.equal(cap.opts.agent, false, 'phải tắt agent để không dùng lại keepAlive socket');
  assert.equal(Buffer.isBuffer(bufRes.buffer), true);
  assert.equal(bufRes.buffer.toString(), 'ok');
  assert.equal(bufRes.mime, 'application/octet-stream');

  // Slowloris / stream treo: tổng timer timeoutMs phải cắt request kể cả sau khi headers đã về
  const slowCap = {};
  const slowHttps = {
    request(_opts, cb) {
      const req = new EventEmitter();
      req.destroy = () => { slowCap.reqDestroyed = true; };
      req.setTimeout = () => {};
      req.end = () => {
        queueMicrotask(() => {
          const res = new EventEmitter();
          res.statusCode = 200;
          res.headers = { 'content-type': 'image/png' };
          res.destroy = () => { slowCap.resDestroyed = true; };
          cb(res);
          res.emit('data', Buffer.from([1, 2]));
          // Không emit 'end' để mô phỏng stream treo
        });
      };
      return req;
    },
  };
  await assert.rejects(
    pinnedDownloadBuffer('https://slow.example/a.png', { lookupFn: async () => [{ address: '93.184.216.34', family: 4 }], httpsModule: slowHttps, timeoutMs: 30 }),
    /quá thời gian/,
  );
  assert.equal(slowCap.reqDestroyed, true);
  assert.equal(slowCap.resDestroyed, true);

  // readCappedResponse cắt ngay theo chunk trên ReadableStream
  let pulls = 0;
  const stream = new ReadableStream({
    pull(ctrl) {
      pulls++;
      if (pulls <= 3) ctrl.enqueue(new Uint8Array(60));
      else ctrl.close();
    },
  });
  await assert.rejects(readCappedResponse(new Response(stream, { status: 200 }), 100), /ảnh quá lớn/);
  assert.equal(pulls, 2, 'phải hủy stream ngay khi vượt maxBytes ở chunk 2');

  // createVision: đọc ảnh cục bộ /api/webchat/media/<24hex>.png qua localMediaDir (0 gọi mạng) & chặn traversal
  const dir = mkdtempSync(join(tmpdir(), 'oz-vis-local-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const hex24 = '0123456789abcdef01234567';
  writeFileSync(join(dir, `${hex24}.png`), Buffer.from([137, 80, 78, 71]));
  let fetchCalls = 0;
  const visionLocal = createVision({
    apiKey: 'k-test',
    localMediaDir: dir,
    fetchImpl: async (u) => {
      fetchCalls++;
      assert.match(String(u), /generativelanguage\.googleapis\.com/);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"tenHang":"Cảm biến"}' }] } }] }), { status: 200 });
    },
  });
  const localOut = await visionLocal.readSpecs(`/api/webchat/media/${hex24}.png`);
  assert.equal(localOut.tenHang, 'Cảm biến');
  assert.equal(fetchCalls, 1, 'chỉ gọi fetch tới Gemini, 0 gọi HTTP localhost cho ảnh cục bộ');
  await assert.rejects(visionLocal.readSpecs('/api/webchat/media/../../etc/passwd'), /không hợp lệ/);
  await assert.rejects(visionLocal.readSpecs('/api/webchat/media/not-hex.png'), /không hợp lệ/);

  const visionDnsBlock = createVision({
    apiKey: 'k-test',
    lookupFn: async () => [{ address: '127.0.0.1', family: 4 }],
    fetchImpl: async () => { throw new Error('không được gọi mạng'); },
  });
  await assert.rejects(visionDnsBlock.readSpecs('https://rebind.example/a.png'), /dns-private-ip/);
});
