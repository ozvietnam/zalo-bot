import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { openStore } from '../../core/store.js';
import {
  OUTBOX_REPLAY_WINDOW_GIAY,
  taoChuKyOutbox,
  xacMinhChuKyOutbox,
  createKhachOutboxWebhookHandler,
} from '../../core/khach-api-adapter.js';

test('050: taoChuKyOutbox & xacMinhChuKyOutbox khớp chuẩn oz-khach-api `${ts}.${rawBody}` và cửa sổ 300s', () => {
  const payload = JSON.stringify({ outboxId: 'ob_050', suKien: 'XOA_DU_LIEU_BVDLCN' });
  const secret = 'sec_outbox_050';
  const nowMs = 1_765_000_500_000;
  const nowSec = Math.floor(nowMs / 1000);
  const tsStr = String(nowSec);

  const expected = `sha256=${createHmac('sha256', secret).update(`${tsStr}.${payload}`, 'utf8').digest('hex')}`;
  const sig = taoChuKyOutbox(payload, secret, tsStr);
  assert.equal(sig, expected);
  assert.equal(OUTBOX_REPLAY_WINDOW_GIAY, 300);

  // Positional API khớp oz-khach-api/src/outbox.ts
  assert.equal(xacMinhChuKyOutbox(Buffer.from(payload), sig, secret, tsStr, 300, nowMs), true);
  assert.equal(xacMinhChuKyOutbox(payload, sig, secret, String(nowSec - 300), 300, nowMs), false);
  assert.equal(
    xacMinhChuKyOutbox(payload, taoChuKyOutbox(payload, secret, String(nowSec - 300)), secret, String(nowSec - 300), 300, nowMs),
    true,
  );
  assert.equal(
    xacMinhChuKyOutbox(payload, taoChuKyOutbox(payload, secret, String(nowSec - 301)), secret, String(nowSec - 301), 300, nowMs),
    false,
  );
  assert.equal(
    xacMinhChuKyOutbox(payload, taoChuKyOutbox(payload, secret, String(nowSec + 301)), secret, String(nowSec + 301), 300, nowMs),
    false,
  );

  // Chặn mọi chuỗi timestamp sai định dạng khi requireTimestamp=true
  for (const badTs of [undefined, null, '', '   ', 'abc', '1e9', '-5', `${tsStr}.5`, {}, true]) {
    const legacySig = taoChuKyOutbox(payload, secret);
    assert.equal(
      xacMinhChuKyOutbox(payload, legacySig, secret, { timestampSec: badTs, nowMs, requireTimestamp: true }),
      false,
      `Phải chặn badTs=${String(badTs)}`,
    );
  }
});

test('050: POST /api/webhooks/khach-outbox fail-closed thiếu/hết hạn/trộn X-OZ-Timestamp và nhận đúng biên ±300s', async (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());

  const nowMs = 1_765_001_000_000;
  const nowSec = Math.floor(nowMs / 1000);
  const secret = 'sec_http_050';
  const handler = createKhachOutboxWebhookHandler({
    outboxSecret: secret,
    store,
    now: () => new Date(nowMs),
  });
  const srv = http.createServer((req, res) => {
    if (!handler(req, res)) { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const url = `http://127.0.0.1:${srv.address().port}/api/webhooks/khach-outbox`;

  const mkPayload = (outboxId) => JSON.stringify({
    outboxId,
    suKien: 'XOA_DU_LIEU_BVDLCN',
    duLieu: { lyDo: 'YEU_CAU_KHACH', cacLienKetKenh: [{ kenh: 'web_letan', dinhDanhKenh: `vis_${outboxId}` }] },
  });

  // 1. Thiếu X-OZ-Timestamp kể cả khi ký legacy body-only -> 401
  const pNoTs = mkPayload('no_ts');
  const rNoTs = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-OZ-Chu-Ky': taoChuKyOutbox(pNoTs, secret) },
    body: pNoTs,
  });
  assert.equal(rNoTs.status, 401);

  // 2. Quá hạn quá khứ (-301s) & tương lai (+301s) -> 401
  for (const [tag, offset] of [['old_301', -301], ['fut_301', 301]]) {
    const p = mkPayload(tag);
    const ts = String(nowSec + offset);
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-OZ-Timestamp': ts, 'X-OZ-Chu-Ky': taoChuKyOutbox(p, secret, ts) },
      body: p,
    });
    assert.equal(r.status, 401, `${tag} phải trả 401`);
  }

  // 3. Tráo timestamp (+1s) hoặc tráo khoảng trắng rawBody -> 401
  const pTamper = mkPayload('tamper');
  const tsOk = String(nowSec);
  const sigOk = taoChuKyOutbox(pTamper, secret, tsOk);
  const rSwapTs = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-OZ-Timestamp': String(nowSec + 1), 'X-OZ-Chu-Ky': sigOk },
    body: pTamper,
  });
  assert.equal(rSwapTs.status, 401);

  const rSwapBody = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-OZ-Timestamp': tsOk, 'X-OZ-Chu-Ky': sigOk },
    body: `${pTamper} `,
  });
  assert.equal(rSwapBody.status, 401);

  // 4. Timestamp sai cú pháp hoặc gửi header trùng lặp -> 401
  for (const badTs of ['', 'abc', '1765001000.5', '1e9', '-5']) {
    const p = mkPayload('bad_fmt');
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-OZ-Timestamp': badTs, 'X-OZ-Chu-Ky': taoChuKyOutbox(p, secret, badTs) },
      body: p,
    });
    assert.equal(r.status, 401, `badTs=${badTs} phải 401`);
  }
  const rDupHdr = await fetch(url, {
    method: 'POST',
    headers: [
      ['content-type', 'application/json'],
      ['x-oz-timestamp', tsOk],
      ['x-oz-timestamp', tsOk],
      ['x-oz-chu-ky', sigOk],
    ],
    body: pTamper,
  });
  assert.equal(rDupHdr.status, 401);

  // 5. Đúng biên ±300s -> 200 và xoá dữ liệu BVDLCN
  for (const [tag, offset] of [['edge_minus_300', -300], ['edge_plus_300', 300]]) {
    const cid = `web:vis_${tag}`;
    store.messages.add({ conv_id: cid, chat_id: cid, speaker: 'khach', text: 'Chào em', at: new Date(nowMs).toISOString() });
    const p = mkPayload(tag);
    const ts = String(nowSec + offset);
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-OZ-Timestamp': ts, 'X-OZ-Chu-Ky': taoChuKyOutbox(p, secret, ts) },
      body: p,
    });
    assert.equal(r.status, 200, `${tag} phải trả 200`);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.deepEqual(j.erasedConvs.sort(), [`vis_${tag}`, `web:vis_${tag}`]);
    assert.equal(store.messages.recent(cid, 10).length, 0);
  }

  // 6. Khử trùng lặp (dedupe) theo header X-OZ-Outbox-Id kể cả khi body không gửi outboxId và qua restart (Spec 053)
  const cidHdr = 'web:vis_hdr_dedupe';
  store.messages.add({ conv_id: cidHdr, chat_id: cidHdr, speaker: 'khach', text: 'Tin mẫu', at: new Date(nowMs).toISOString() });
  const pHdr = JSON.stringify({ suKien: 'XOA_DU_LIEU_BVDLCN', duLieu: { lyDo: 'YEU_CAU_KHACH', cacLienKetKenh: [{ kenh: 'web_letan', dinhDanhKenh: 'vis_hdr_dedupe' }] } });
  const rHdr1 = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-OZ-Timestamp': tsOk, 'X-OZ-Chu-Ky': taoChuKyOutbox(pHdr, secret, tsOk), 'X-OZ-Outbox-Id': 'hdr-ob-901' },
    body: pHdr,
  });
  assert.equal(rHdr1.status, 200);
  const jHdr1 = await rHdr1.json();
  assert.equal(jHdr1.outboxId, 'hdr-ob-901');
  assert.equal(jHdr1.duplicate, undefined);

  const pHdrRetry = JSON.stringify({ suKien: 'XOA_DU_LIEU_BVDLCN', duLieu: { lyDo: 'RETRY', cacLienKetKenh: [{ kenh: 'web_letan', dinhDanhKenh: 'vis_hdr_dedupe' }] } });
  const handlerRestarted = createKhachOutboxWebhookHandler({ outboxSecret: secret, store, now: () => new Date(nowMs) });
  const srvRestarted = http.createServer((req, res) => { if (!handlerRestarted(req, res)) { res.writeHead(404); res.end(); } });
  await new Promise((r) => srvRestarted.listen(0, '127.0.0.1', r));
  t.after(() => srvRestarted.close());
  const rHdrDup = await fetch(`http://127.0.0.1:${srvRestarted.address().port}/api/webhooks/khach-outbox`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-OZ-Timestamp': tsOk, 'X-OZ-Chu-Ky': taoChuKyOutbox(pHdrRetry, secret, tsOk), 'X-OZ-Outbox-Id': 'hdr-ob-901' },
    body: pHdrRetry,
  });
  assert.equal(rHdrDup.status, 200);
  const jHdrDup = await rHdrDup.json();
  assert.equal(jHdrDup.outboxId, 'hdr-ob-901');
  assert.equal(jHdrDup.duplicate, true);
  assert.deepEqual(jHdrDup.erasedConvs, []);
});
