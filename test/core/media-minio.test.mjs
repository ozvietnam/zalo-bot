// Kiểm thử T1205: Lưu ảnh bền vững vào MinIO nội bộ (AWS SigV4) & phân loại 4 loại ảnh (TDD đỏ-trước).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { signS3PutRequest, createMediaArchive, classifyImagePurpose } from '../../core/media-minio.js';

const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

function expectedSigV4({ method = 'PUT', host, canonicalUri, region, accessKey, secretKey, contentSha256, amzDate }) {
  const dateStamp = amzDate.slice(0, 8);
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${contentSha256}\nx-amz-date:${amzDate}\n`;
  const canonicalRequest = [method, canonicalUri, '', canonicalHeaders, signedHeaders, contentSha256].join('\n');
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const kDate = hmac(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = hmac(kSigning, stringToSign).toString('hex');
  return `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
}

test('T1205: signS3PutRequest tạo chữ ký AWS SigV4 đúng chuẩn, xử lý trailing slash & base path, không lộ secretKey', () => {
  const payloadHash = sha256Hex(Buffer.from('demo-image-bytes'));
  const now = new Date('2026-12-03T08:23:13.000Z');
  const signed = signS3PutRequest({
    endpoint: 'https://minio.example.test:9000/s3-gw/',
    bucket: 'zalo-bot-media',
    objectKey: '2026/12/03/abc123.jpg',
    region: 'ap-southeast-1',
    accessKey: 'minio-test-access-key',
    secretKey: 'minio-test-secret-key-very-private',
    contentType: 'image/jpeg',
    payloadHash,
    now,
  });

  assert.equal(signed.url, 'https://minio.example.test:9000/s3-gw/zalo-bot-media/2026/12/03/abc123.jpg');
  assert.equal(signed.headers.host, 'minio.example.test:9000');
  assert.equal(signed.headers['content-type'], 'image/jpeg');
  assert.equal(signed.headers['x-amz-content-sha256'], payloadHash);
  assert.equal(signed.headers['x-amz-date'], '20261203T082313Z');

  const wantAuth = expectedSigV4({
    host: 'minio.example.test:9000',
    canonicalUri: '/s3-gw/zalo-bot-media/2026/12/03/abc123.jpg',
    region: 'ap-southeast-1',
    accessKey: 'minio-test-access-key',
    secretKey: 'minio-test-secret-key-very-private',
    contentSha256: payloadHash,
    amzDate: '20261203T082313Z',
  });
  assert.equal(signed.headers.authorization, wantAuth);
  assert.equal(JSON.stringify(signed).includes('minio-test-secret-key-very-private'), false);

  const rootSigned = signS3PutRequest({
    endpoint: 'https://minio.example.test/',
    bucket: '/media/',
    objectKey: '/2026/12/03/file.png',
    accessKey: 'ak-root',
    secretKey: 'sk-root',
    payloadHash,
    now,
  });
  assert.equal(rootSigned.url, 'https://minio.example.test/media/2026/12/03/file.png');
});

test('T1205: signS3PutRequest báo lỗi sạch khi thiếu tham số và không lộ bí mật', () => {
  assert.throws(
    () => signS3PutRequest({
      endpoint: 'https://minio.example.test',
      bucket: 'b',
      objectKey: 'k.jpg',
      accessKey: '',
      secretKey: 'secret-should-not-leak',
      payloadHash: '0'.repeat(64),
    }),
    (err) => !String(err.message).includes('secret-should-not-leak') && !String(err.message).includes('minio.example.test'),
  );
});

test('T1205: createMediaArchive trả not-configured khi thiếu cấu hình MinIO (không crash)', async () => {
  let called = 0;
  const archive = createMediaArchive({
    endpoint: '',
    accessKey: '',
    secretKey: '',
    fetchImpl: async () => { called += 1; throw new Error('must not fetch'); },
  });
  const res = await archive.ingestFromUrl('https://cdn.example.test/item.jpg', { channel: 'web', convId: 'c1' });
  assert.deepEqual(res, { ok: false, reason: 'not-configured' });
  assert.equal(called, 0);
});

test('T1205: ingestFromUrl từ chối sourceUrl không phải http/https', async () => {
  let called = 0;
  const archive = createMediaArchive({
    endpoint: 'https://minio.example.test',
    accessKey: 'ak-1',
    secretKey: 'sk-1',
    fetchImpl: async () => { called += 1; throw new Error('must not fetch'); },
  });
  for (const bad of ['ftp://cdn.example.test/a.jpg', 'javascript:alert(1)', 'not-a-url', '']) {
    const r = await archive.ingestFromUrl(bad);
    assert.deepEqual(r, { ok: false, reason: 'invalid-url' });
  }
  assert.equal(called, 0);
});

test('T1205: ingestFromUrl tải ảnh, tính sha256, tạo objectKey theo UTC và PUT thành công lên MinIO', async () => {
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  const expectedSha = sha256Hex(bytes);
  const requests = [];
  const archive = createMediaArchive({
    endpoint: 'https://minio.example.test',
    bucket: 'zalo-bot-media',
    accessKey: 'ak-prod-test',
    secretKey: 'sk-prod-test',
    region: 'us-east-1',
    // 18:30Z ngày 03/12 tương ứng 01:30 ngày 04/12 giờ VN — khóa cứng objectKey dùng ngày UTC!
    now: () => new Date('2026-12-03T18:30:00.000Z'),
    fetchImpl: async (url, opts = {}) => {
      requests.push({ url, method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body });
      if ((opts.method || 'GET') === 'GET') {
        return new Response(bytes, { status: 200, headers: { 'content-type': 'image/jpeg; charset=binary' } });
      }
      return new Response('', { status: 200 });
    },
  });

  const res = await archive.ingestFromUrl('https://cdn.example.test/photo.jpg', { channel: 'zalo', convId: 'z:123' });
  assert.equal(res.ok, true);
  assert.equal(res.sha256, expectedSha);
  assert.equal(res.mimeType, 'image/jpeg');
  assert.equal(res.sizeBytes, bytes.length);
  assert.equal(res.objectKey, `2026/12/03/${expectedSha}.jpg`);
  assert.equal(res.storageUri, `minio://zalo-bot-media/2026/12/03/${expectedSha}.jpg`);

  assert.equal(requests.length, 2);
  assert.equal(requests[1].method, 'PUT');
  assert.equal(requests[1].url, `https://minio.example.test/zalo-bot-media/2026/12/03/${expectedSha}.jpg`);
  assert.equal(requests[1].headers['x-amz-content-sha256'], expectedSha);
  assert.equal(requests[1].headers['x-amz-date'], '20261203T183000Z');
  assert.match(requests[1].headers.authorization, /^AWS4-HMAC-SHA256 Credential=ak-prod-test\/20261203\/us-east-1\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
});

test('T1205: ingestFromUrl nhận diện đúng PNG, WEBP, magic bytes và fallback .bin', async () => {
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
  const webpMagic = Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1');
  const unknownBytes = Buffer.from('plain-binary-blob');

  const cases = [
    { url: 'https://cdn.example.test/1', ct: 'image/png', body: Buffer.from('png'), wantMime: 'image/png', wantExt: 'png' },
    { url: 'https://cdn.example.test/2', ct: 'image/webp', body: Buffer.from('webp'), wantMime: 'image/webp', wantExt: 'webp' },
    { url: 'https://cdn.example.test/3', ct: 'application/octet-stream', body: pngMagic, wantMime: 'image/png', wantExt: 'png' },
    { url: 'https://cdn.example.test/4', ct: '', body: webpMagic, wantMime: 'image/webp', wantExt: 'webp' },
    { url: 'https://cdn.example.test/5', ct: 'application/octet-stream', body: unknownBytes, wantMime: 'application/octet-stream', wantExt: 'bin' },
  ];

  for (const c of cases) {
    const archive = createMediaArchive({
      endpoint: 'https://minio.example.test',
      accessKey: 'ak',
      secretKey: 'sk',
      now: () => new Date('2026-12-03T01:00:00Z'),
      fetchImpl: async (_url, opts = {}) => {
        if ((opts.method || 'GET') === 'GET') {
          return new Response(c.body, { status: 200, headers: c.ct ? { 'content-type': c.ct } : {} });
        }
        return new Response('', { status: 200 });
      },
    });
    const r = await archive.ingestFromUrl(c.url);
    assert.equal(r.ok, true, c.url);
    assert.equal(r.mimeType, c.wantMime, c.url);
    assert.ok(r.objectKey.endsWith(`.${c.wantExt}`), `${r.objectKey} phải kết thúc bằng .${c.wantExt}`);
  }
});

test('T1205: ingestFromUrl từ chối ảnh vượt maxBytes (cả content-length và body thực)', async () => {
  let putCalled = 0;
  const archiveHeader = createMediaArchive({
    endpoint: 'https://minio.example.test',
    accessKey: 'ak',
    secretKey: 'sk',
    maxBytes: 100,
    fetchImpl: async (_url, opts = {}) => {
      if (opts.method === 'PUT') { putCalled += 1; return new Response('', { status: 200 }); }
      return new Response(Buffer.alloc(10), { status: 200, headers: { 'content-length': '200', 'content-type': 'image/jpeg' } });
    },
  });
  assert.deepEqual(await archiveHeader.ingestFromUrl('https://cdn.example.test/big1.jpg'), { ok: false, reason: 'too-large' });
  assert.equal(putCalled, 0);

  const archiveBody = createMediaArchive({
    endpoint: 'https://minio.example.test',
    accessKey: 'ak',
    secretKey: 'sk',
    maxBytes: 100,
    fetchImpl: async (_url, opts = {}) => {
      if (opts.method === 'PUT') { putCalled += 1; return new Response('', { status: 200 }); }
      return new Response(Buffer.alloc(101), { status: 200, headers: { 'content-type': 'image/jpeg' } });
    },
  });
  assert.deepEqual(await archiveBody.ingestFromUrl('https://cdn.example.test/big2.jpg'), { ok: false, reason: 'too-large' });
  assert.equal(putCalled, 0);
});

test('T1205: ingestFromUrl lỗi tải ảnh trả download-failed kèm status, không lộ bí mật', async () => {
  const archive = createMediaArchive({
    endpoint: 'https://minio.example.test',
    accessKey: 'ak-secret-1',
    secretKey: 'sk-secret-1',
    fetchImpl: async () => new Response('Not Found', { status: 404 }),
  });
  const r = await archive.ingestFromUrl('https://cdn.example.test/missing.jpg');
  assert.deepEqual(r, { ok: false, reason: 'download-failed', status: 404 });
});

test('T1205: ingestFromUrl lỗi PUT/mạng trả upload-failed và tuyệt đối không lộ endpoint/accessKey/secretKey/chữ ký (Điều IX)', async () => {
  const ep = 'https://minio.example.test/internal-bucket-gw';
  const ak = 'AKIA_TEST_KEY_9988';
  const sk = 'SECRET_KEY_MUST_NOT_LEAK_7766';
  const body = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

  const archiveHttpErr = createMediaArchive({
    endpoint: ep,
    accessKey: ak,
    secretKey: sk,
    fetchImpl: async (_url, opts = {}) => {
      if ((opts.method || 'GET') === 'GET') {
        return new Response(body, { status: 200, headers: { 'content-type': 'image/jpeg' } });
      }
      return new Response(`AccessDenied at ${ep} key=${ak}`, { status: 403 });
    },
  });
  const resHttp = await archiveHttpErr.ingestFromUrl('https://cdn.example.test/a.jpg');
  assert.deepEqual(resHttp, { ok: false, reason: 'upload-failed', status: 403 });
  const dumpedHttp = JSON.stringify(resHttp);
  assert.equal(dumpedHttp.includes(ep) || dumpedHttp.includes(ak) || dumpedHttp.includes(sk), false);

  const warns = [];
  const archiveNetErr = createMediaArchive({
    endpoint: ep,
    accessKey: ak,
    secretKey: sk,
    log: { warn: (...args) => warns.push(args.join(' ')) },
    fetchImpl: async (_url, opts = {}) => {
      if ((opts.method || 'GET') === 'GET') {
        return { ok: true, status: 200, headers: { 'Content-Type': 'image/webp' }, arrayBuffer: async () => body };
      }
      throw new Error(`ECONNREFUSED ${ep} ${ak} ${sk} Signature=deadbeef1234`);
    },
  });
  const resNet = await archiveNetErr.ingestFromUrl('https://cdn.example.test/a.webp');
  assert.deepEqual(resNet, { ok: false, reason: 'upload-failed', status: 0 });
  const dumpedNet = JSON.stringify(resNet) + ' ' + warns.join('\n');
  for (const leak of [ep, ak, sk, 'deadbeef1234']) {
    assert.equal(dumpedNet.includes(leak), false, `kết quả hoặc log lộ "${leak}"`);
  }
  assert.equal(warns.length, 1);
  assert.equal(JSON.stringify(resNet).includes('ECONNREFUSED'), false);
});

test('T1205: classifyImagePurpose nhận diện complaint_damage và đòi requiresImmediateHandoff: true', () => {
  const samples = [
    { caption: 'Hàng về bị vỡ góc và móp thùng hết rồi em' },
    { caption: 'Thùng bị ướt và rách, giao thiếu hàng' },
    { ocrText: 'Biên bản giao sai mẫu, yêu cầu khiếu nại đền bù nứt vỡ' },
    { caption: 'hang bi vo va mop meo khi nhan' },
    { visionSpecs: { tenHang: 'Hàng bị hỏng nặng không dùng được' } },
  ];
  for (const s of samples) {
    const r = classifyImagePurpose(s);
    assert.deepEqual(r, {
      category: 'complaint_damage',
      requiresImmediateHandoff: true,
      handoffReason: 'khieu-nai-hang-loi',
      labels: ['anh-khieu-nai'],
    }, JSON.stringify(s));
  }
});

test('T1205: classifyImagePurpose không bắt nhầm complaint_damage cho từ bình thường ("bể cá", "vỏ nhựa", "màu hồng", "bé")', () => {
  const benign = [
    { caption: 'Bể cá mini để bàn văn phòng' },
    { caption: 'Hàng bể cá thủy tinh trang trí' },
    { caption: 'Hàng vỏ nhựa ABS chịu nhiệt' },
    { visionSpecs: { tenHang: 'Máy bơm nước vỏ nhựa ABS', congDung: 'Bơm nước sạch cho hồ cá' } },
    { caption: 'Bình giữ nhiệt màu hồng 500ml' },
    { caption: 'Ghế ăn dặm cho bé có đệm êm' },
    { caption: 'Cây lau nhà hơi nước steam mop 1500W' },
  ];
  for (const s of benign) {
    const r = classifyImagePurpose(s);
    assert.equal(r.category, 'product_spec', `bắt nhầm "${JSON.stringify(s)}" thành ${r.category}`);
    assert.equal(r.requiresImmediateHandoff, false);
  }
});

test('T1205: classifyImagePurpose nhận diện payment_receipt, trích txRef & bankHint, luôn giữ bankWebhookVerified === false', () => {
  const r1 = classifyImagePurpose({
    ocrText: 'Techcombank Chuyển khoản thành công 5.000.000 VND Mã giao dịch FT263370123456',
  });
  assert.equal(r1.category, 'payment_receipt');
  assert.equal(r1.bankWebhookVerified, false);
  assert.equal(r1.requiresImmediateHandoff, false);
  assert.deepEqual(r1.labels, ['anh-bien-lai-ck']);
  assert.equal(r1.payment.txRef, 'FT263370123456');
  assert.equal(r1.payment.bankHint, 'Techcombank');

  const r2 = classifyImagePurpose({
    caption: 'Em gửi ảnh ủy nhiệm chi BIDV',
    ocrText: 'Số tham chiếu: BIDV2026120388',
  });
  assert.equal(r2.category, 'payment_receipt');
  assert.equal(r2.bankWebhookVerified, false);
  assert.equal(r2.payment.txRef, 'BIDV2026120388');
  assert.equal(r2.payment.bankHint, 'BIDV');

  const r3 = classifyImagePurpose({
    ocrText: 'VietQR Napas Giao dịch thành công Vietcombank',
  });
  assert.equal(r3.category, 'payment_receipt');
  assert.equal(r3.bankWebhookVerified, false);
  assert.equal(r3.payment.txRef, null);
  assert.equal(r3.payment.bankHint, 'Vietcombank');
});

test('T1205: classifyImagePurpose nhận diện platform_cart (1688/Taobao/Tmall/Alibaba/¥/chữ Trung)', () => {
  const samples = [
    { caption: 'Tính hộ em giỏ hàng 1688 này với ạ' },
    { ocrText: 'Taobao 已选2件 ¥ 168.00' },
    { ocrText: 'Tmall 10件起批 CNY 450' },
    { caption: 'Link alibaba giá 250 RMB' },
    { visionSpecs: { chuTrongAnh: '¥99.50' } },
  ];
  for (const s of samples) {
    const r = classifyImagePurpose(s);
    assert.deepEqual(r, {
      category: 'platform_cart',
      suggestedPack: 'cskh',
      suggestedTier: 1,
      requiresImmediateHandoff: false,
      labels: ['anh-san-tmdt'],
    }, JSON.stringify(s));
  }
});

test('T1205: classifyImagePurpose mặc định product_spec và ưu tiên đúng thứ tự khi trùng dấu hiệu', () => {
  assert.deepEqual(classifyImagePurpose(), {
    category: 'product_spec',
    suggestedPack: 'hs',
    requiresImmediateHandoff: false,
    labels: ['anh-hang-hoa'],
  });
  assert.deepEqual(classifyImagePurpose({
    caption: 'Báo mã HS giúp em',
    visionSpecs: { tenHang: 'Cảm biến tiệm cận', chuTrongAnh: 'MODEL F3C', congDung: 'Đo khoảng cách' },
  }), {
    category: 'product_spec',
    suggestedPack: 'hs',
    requiresImmediateHandoff: false,
    labels: ['anh-hang-hoa'],
  });

  // Khiếu nại ưu tiên hơn sàn TMĐT
  assert.equal(
    classifyImagePurpose({ caption: 'Hàng đặt trên 1688 về bị vỡ nát' }).category,
    'complaint_damage',
  );
  // Biên lai ưu tiên hơn sàn TMĐT
  assert.equal(
    classifyImagePurpose({ caption: 'Chuyển khoản thành công thanh toán đơn Taobao FT2633799887766' }).category,
    'payment_receipt',
  );
});

test('T1205: Điều VI & Điều IX — core/media-minio.js < 240 dòng, 0 dependency ngoài, không gửi tin hay lộ bí mật', () => {
  const src = readFileSync(join(process.cwd(), 'core/media-minio.js'), 'utf8');
  const lines = src.split('\n').length;
  assert.ok(lines < 240, `core/media-minio.js đang ${lines} dòng (phải < 240)`);
  assert.equal(/\.sendText\(/.test(src), false, 'không được gọi .sendText(');
  assert.equal(/core\/gate/.test(src), false, 'không được phụ thuộc core/gate');
  assert.equal(/\b192\.168\.|\b10\.\d+\./.test(src), false, 'cấm IP nội bộ');
  const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  for (const imp of imports) {
    assert.ok(imp.startsWith('node:') || imp.startsWith('./'), `không được dùng dependency ngoài: ${imp}`);
  }
});

test('ZALO-R3-01: ingestFromUrl chặn SSRF/DNS rebinding, ép redirect:error & cắt stream vượt maxBytes', async () => {
  let fetchCalls = 0;
  const archive = createMediaArchive({
    endpoint: 'http://127.0.0.1:9000',
    accessKey: 'ak',
    secretKey: 'sk',
    maxBytes: 100,
    fetchImpl: async (_url, opts = {}) => {
      fetchCalls++;
      assert.equal(opts.redirect, 'error');
      const stream = new ReadableStream({
        start(ctrl) {
          ctrl.enqueue(new Uint8Array(60));
          ctrl.enqueue(new Uint8Array(60));
          ctrl.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'content-type': 'image/png' } });
    },
  });

  for (const bad of ['http://127.0.0.1/a.png', 'https://127.0.0.1/a.png', 'https://[::1]/a.png', 'https://127.0.0.1.sslip.io/a.png', 'https://a.lvh.me/a.png']) {
    assert.deepEqual(await archive.ingestFromUrl(bad), { ok: false, reason: 'invalid-url' }, bad);
  }
  assert.equal(fetchCalls, 0);

  // Vượt maxBytes khi đọc stream chunked (không có content-length)
  assert.deepEqual(await archive.ingestFromUrl('https://cdn.example.test/stream-big.png'), { ok: false, reason: 'too-large' });
  assert.equal(fetchCalls, 1);

  // DNS lookupFn trả IP nội bộ phải chặn trước khi tải
  let dnsFetchCalls = 0;
  const archiveDns = createMediaArchive({
    endpoint: 'http://127.0.0.1:9000',
    accessKey: 'ak',
    secretKey: 'sk',
    lookupFn: async () => [{ address: '169.254.169.254', family: 4 }],
    fetchImpl: async () => { dnsFetchCalls++; throw new Error('must not fetch'); },
  });
  assert.deepEqual(await archiveDns.ingestFromUrl('https://rebind.example/a.png'), { ok: false, reason: 'invalid-url' });
  assert.equal(dnsFetchCalls, 0);

  // Mặc định fetchImpl === fetch đi qua pinnedDownloadBuffer (chặn IP nội bộ từ lookupFn mà không chạm mạng)
  const archivePinned = createMediaArchive({
    endpoint: 'http://127.0.0.1:9000',
    accessKey: 'ak',
    secretKey: 'sk',
    lookupFn: async () => [{ address: '127.0.0.1', family: 4 }],
  });
  assert.deepEqual(await archivePinned.ingestFromUrl('https://rebind-pinned.example/a.png'), { ok: false, reason: 'invalid-url' });
});
