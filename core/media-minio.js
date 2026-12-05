// core/media-minio.js — Lưu ảnh bền vững vào MinIO nội bộ (AWS SigV4) & phân loại 4 loại ảnh nghiệp vụ (T1205).
// Thuần Node chuẩn (node:crypto + fetch); không gửi tin (Điều I), không lộ thông tin máy chủ/khóa (Điều IX).
import { createHash, createHmac } from 'node:crypto';
import { redact } from './redact.js';
import { pinnedDownloadBuffer, readCappedResponse, validateExternalMediaUrl } from './ssrf-guard.js';
import { normVi } from './text.js';

const MIME_TO_EXT = {
  'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'image/gif': 'gif', 'image/bmp': 'bmp', 'image/svg+xml': 'svg', 'application/pdf': 'pdf',
};

const BANK_HINTS = [
  [/\b(?:techcombank|tcb)\b/, 'Techcombank'], [/\b(?:vietcombank|vcb)\b/, 'Vietcombank'],
  [/\b(?:vietinbank|ctg)\b/, 'VietinBank'], [/\bbidv\b/, 'BIDV'],
  [/\b(?:mbbank|mb bank|ngan hang mb)\b/, 'MB Bank'], [/\bacb\b/, 'ACB'],
  [/\bvpbank\b/, 'VPBank'], [/\btpbank\b/, 'TPBank'], [/\bsacombank\b/, 'Sacombank'],
  [/\bagribank\b/, 'Agribank'], [/\bvib\b/, 'VIB'], [/\bhdbank\b/, 'HDBank'],
  [/\bmsb\b/, 'MSB'], [/\bocb\b/, 'OCB'], [/\bseabank\b/, 'SeABank'],
  [/\bshb\b/, 'SHB'], [/\beximbank\b/, 'Eximbank'], [/\blpbank\b/, 'LPBank'],
  [/\btimo\b/, 'Timo'], [/\bmomo\b/, 'MoMo'], [/\bzalopay\b/, 'ZaloPay'],
];

const DAMAGE_ACCENTED_RE = /(?:^|[^\p{L}])(?:vỡ|móp|ướt|rách|hỏng|nứt(?:\s+vỡ)?|khiếu\s+nại|đền\s+bù|thiếu\s+hàng|sai\s+mẫu|sai\s+màu)(?![\p{L}])/u;
const BE_DAMAGE_RE = /(?:^|[^\p{L}])bể(?!\s+(?:cá|bơi|nước|chứa|lọc|kính|phốt)(?![\p{L}]))(?![\p{L}])/u;
const DAMAGE_PHRASE_NORM_RE = /\b(?:thieu hang|khieu nai|den bu|hu hong|hang loi|mop meo|rach nat|bi mop|bi uot|bi rach|bi nut|mop thung|mop hop|mop goc)\b/;
const DAMAGE_UNACCENTED_RAW_RE = /(?:^|[^\p{L}])(?:bi vo|vo nat|bi be|be vo|bi hong|hang hong|nut vo|sai mau|uot|rach)(?![\p{L}])/u;
const PAYMENT_RE = /\b(?:chuyen khoan thanh cong|giao dich thanh cong|uy nhiem chi|unc|vietqr|napas|ma giao dich|so tham chieu|bien lai|ft\d{8,})\b/;
const PLATFORM_NORM_RE = /\b(?:1688|taobao|tmall|alibaba|gio hang|rmb|cny)\b/;
const PLATFORM_RAW_RE = /[¥￥]|已选|件起批/;

const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
const encodeRfc3986 = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

function parseHttpUrl(raw) {
  try {
    const u = new URL(String(raw ?? '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch { return null; }
}

/** Ký yêu cầu S3 path-style theo chuẩn AWS Signature Version 4. Không bao giờ trả hay lộ secretKey. */
export function signS3PutRequest({
  method = 'PUT', endpoint, bucket, objectKey, region = 'us-east-1',
  accessKey, secretKey, contentType = 'application/octet-stream', payloadHash, now = new Date(),
} = {}) {
  const parsed = parseHttpUrl(endpoint);
  const cleanBucket = String(bucket ?? '').replace(/^\/+|\/+$/g, '');
  const cleanKey = String(objectKey ?? '').replace(/^\/+/, '');
  const ak = String(accessKey ?? '').trim();
  const sk = String(secretKey ?? '');
  const reg = String(region ?? 'us-east-1').trim() || 'us-east-1';
  if (!parsed || !cleanBucket || !cleanKey || !ak || !sk) throw new Error('Thieu thong tin ky yeu cau S3');

  const d = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(d.getTime())) throw new Error('Thoi gian ky S3 khong hop le');

  const amzDate = d.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const basePath = parsed.pathname.replace(/\/+$/, '');
  const encodedKey = cleanKey.split('/').filter(Boolean).map(encodeRfc3986).join('/');
  const canonicalUri = `${basePath}/${encodeRfc3986(cleanBucket)}/${encodedKey}`;
  const host = parsed.host.toLowerCase();
  const hash = payloadHash ? String(payloadHash).trim() : 'UNSIGNED-PAYLOAD';
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${hash}\nx-amz-date:${amzDate}\n`;
  const canonicalRequest = [String(method || 'PUT').toUpperCase(), canonicalUri, '', canonicalHeaders, signedHeaders, hash].join('\n');

  const scope = `${dateStamp}/${reg}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${sk}`, dateStamp), reg), 's3'), 'aws4_request');
  const signature = hmac(kSigning, stringToSign).toString('hex');

  return {
    url: `${parsed.origin}${canonicalUri}`,
    headers: {
      host,
      'content-type': contentType,
      'x-amz-content-sha256': hash,
      'x-amz-date': amzDate,
      authorization: `AWS4-HMAC-SHA256 Credential=${ak}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

function detectMediaType(headerCt, buf) {
  const rawCt = String(headerCt ?? '').split(';')[0].trim().toLowerCase();
  if (rawCt && MIME_TO_EXT[rawCt]) return { mimeType: rawCt === 'image/jpg' ? 'image/jpeg' : rawCt, ext: MIME_TO_EXT[rawCt] };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mimeType: 'image/jpeg', ext: 'jpg' };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mimeType: 'image/png', ext: 'png' };
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return { mimeType: 'image/webp', ext: 'webp' };
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString('ascii'))) return { mimeType: 'image/gif', ext: 'gif' };
  return { mimeType: rawCt || 'application/octet-stream', ext: 'bin' };
}

function getHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || '';
  const k = Object.keys(headers).find((h) => h.toLowerCase() === name);
  return k ? String(headers[k] ?? '') : '';
}

function scrubLog(err, secrets) {
  let msg = redact(err?.message || 'unknown-error');
  for (const s of secrets) if (s) msg = msg.split(s).join('***');
  return msg.replace(/Signature=[0-9a-f]+/gi, 'Signature=***');
}

/** Tạo bộ lưu trữ ảnh bền vững lên MinIO nội bộ. Thiếu cấu hình trả not-configured, không crash. */
export function createMediaArchive({
  endpoint = process.env.MINIO_ENDPOINT || '', bucket = process.env.MINIO_BUCKET || 'zalo-bot-media',
  accessKey = process.env.MINIO_ACCESS_KEY || '', secretKey = process.env.MINIO_SECRET_KEY || '',
  region = process.env.MINIO_REGION || 'us-east-1', maxBytes = 10_000_000, timeoutMs = 20_000,
  fetchImpl = fetch, now = () => new Date(), log = null, lookupFn = null, httpsModule = null,
} = {}) {
  const ep = String(endpoint ?? '').trim();
  const bkt = String(bucket ?? '').trim();
  const ak = String(accessKey ?? '').trim();
  const sk = String(secretKey ?? '');
  const reg = String(region ?? 'us-east-1').trim() || 'us-east-1';
  const timeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 20_000;
  const warn = (tag, err) => typeof log?.warn === 'function' && log.warn(tag, scrubLog(err, [ep, ak, sk]));

  async function downloadSource(sourceUrl) {
    if (fetchImpl === fetch) {
      try {
        const { buffer, mime } = await pinnedDownloadBuffer(sourceUrl, {
          maxBytes, timeoutMs: timeout, ...(lookupFn ? { lookupFn } : {}), ...(httpsModule ? { httpsModule } : {}),
        });
        return { ok: true, buf: buffer, ct: mime };
      } catch (err) {
        if (err?.reason === 'invalid-url' || err?.reason === 'too-large') return { ok: false, reason: err.reason };
        warn('media-minio download:', err);
        return { ok: false, reason: 'download-failed', status: err?.status ?? 0 };
      }
    }
    const check = await validateExternalMediaUrl(sourceUrl, { resolveDns: Boolean(lookupFn), ...(lookupFn ? { lookupFn } : {}) });
    if (!check.ok) return { ok: false, reason: 'invalid-url' };
    let dlRes;
    try { dlRes = await fetchImpl(check.url, { redirect: 'error', signal: AbortSignal.timeout(timeout) }); }
    catch (err) { warn('media-minio download:', err); return { ok: false, reason: 'download-failed', status: 0 }; }
    if (!dlRes?.ok) return { ok: false, reason: 'download-failed', status: dlRes?.status ?? 0 };
    try {
      return { ok: true, buf: await readCappedResponse(dlRes, maxBytes), ct: getHeader(dlRes.headers, 'content-type') };
    } catch (err) {
      if (err?.reason === 'too-large') return { ok: false, reason: 'too-large' };
      warn('media-minio read:', err);
      return { ok: false, reason: 'download-failed', status: dlRes.status ?? 0 };
    }
  }

  async function ingestFromUrl(sourceUrl, _meta = {}) {
    if (!parseHttpUrl(ep) || !bkt || !ak || !sk) return { ok: false, reason: 'not-configured' };
    const dl = await downloadSource(sourceUrl);
    if (!dl.ok) return dl;
    const { buf, ct } = dl;
    const sha256 = sha256Hex(buf);
    const { mimeType, ext } = detectMediaType(ct, buf);
    const stamp = typeof now === 'function' ? now() : now;
    const d = stamp instanceof Date ? stamp : new Date(stamp);
    const yyyy = String(d.getUTCFullYear());
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const objectKey = `${yyyy}/${mm}/${dd}/${sha256}.${ext}`;

    let signed;
    try {
      signed = signS3PutRequest({ method: 'PUT', endpoint: ep, bucket: bkt, objectKey, region: reg, accessKey: ak, secretKey: sk, contentType: mimeType, payloadHash: sha256, now: d });
    } catch { return { ok: false, reason: 'upload-failed', status: 0 }; }

    try {
      const putRes = await fetchImpl(signed.url, { method: 'PUT', headers: signed.headers, body: buf, signal: AbortSignal.timeout(timeout) });
      if (!putRes?.ok) return { ok: false, reason: 'upload-failed', status: putRes?.status ?? 0 };
      return { ok: true, sha256, mimeType, sizeBytes: buf.length, objectKey, storageUri: `minio://${bkt}/${objectKey}` };
    } catch (err) {
      warn('media-minio upload:', err);
      return { ok: false, reason: 'upload-failed', status: 0 };
    }
  }

  return { ingestFromUrl };
}

function extractTxRef(raw) {
  const ft = /\b(FT\d{8,}[A-Z0-9]*)\b/i.exec(raw);
  if (ft) return ft[1].toUpperCase();
  const labeled = /(?:mã\s*giao\s*dịch|ma\s*giao\s*dich|số\s*tham\s*chiếu|so\s*tham\s*chieu|mã\s*tham\s*chiếu|ma\s*tham\s*chieu|ref(?:\s*no)?)\s*[:#-]?\s*([A-Z0-9][A-Z0-9_-]{4,31})/i.exec(raw);
  return labeled && /\d/.test(labeled[1]) ? labeled[1] : null;
}

/** Phân loại 4 nhóm ảnh nghiệp vụ: khiếu nại > biên lai CK > giỏ hàng sàn TQ > hàng hóa. */
export function classifyImagePurpose({ caption = '', ocrText = '', visionSpecs = null } = {}) {
  const raw = [caption, ocrText, visionSpecs?.tenHang, visionSpecs?.chuTrongAnh, visionSpecs?.congDung]
    .filter((v) => typeof v === 'string' && v.trim()).join(' ');
  const rawLower = raw.toLowerCase().replace(/\s+/g, ' ').trim();
  const norm = normVi(raw);

  if (DAMAGE_ACCENTED_RE.test(rawLower) || BE_DAMAGE_RE.test(rawLower)
    || DAMAGE_PHRASE_NORM_RE.test(norm) || DAMAGE_UNACCENTED_RAW_RE.test(rawLower)) {
    return { category: 'complaint_damage', requiresImmediateHandoff: true, handoffReason: 'khieu-nai-hang-loi', labels: ['anh-khieu-nai'] };
  }
  if (PAYMENT_RE.test(norm)) {
    const bankHint = BANK_HINTS.find(([re]) => re.test(norm))?.[1] ?? null;
    return { category: 'payment_receipt', payment: { txRef: extractTxRef(raw), bankHint }, bankWebhookVerified: false, requiresImmediateHandoff: false, labels: ['anh-bien-lai-ck'] };
  }
  if (PLATFORM_NORM_RE.test(norm) || PLATFORM_RAW_RE.test(raw)) {
    return { category: 'platform_cart', suggestedPack: 'cskh', suggestedTier: 1, requiresImmediateHandoff: false, labels: ['anh-san-tmdt'] };
  }
  return { category: 'product_spec', suggestedPack: 'hs', requiresImmediateHandoff: false, labels: ['anh-hang-hoa'] };
}
