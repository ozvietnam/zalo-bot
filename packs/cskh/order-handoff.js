// Kết nối Đơn nháp erp-xnk (InboundLead) & tạo thẻ thanh toán VietQR cho gói cố định (T1204).
import { createHash } from 'node:crypto';
import { extractPhone } from '../../core/customers.js';
import { redact } from '../../core/redact.js';
import { buildCompanyPhoneSet, DEFAULT_COMPANY_PHONES, DEFAULT_HOTLINE } from '../../core/sdt.js';
import { formatVnd } from './data.js';

const pickCompanyPhones = (details, ctx, turn) => {
  for (const s of [details?.companyPhones, ctx?.companyPhones, turn?.companyPhones]) {
    if (s?.size || s?.length) return s;
  }
  const hl = String(details?.hotline || ctx?.hotline || turn?.hotline || '').trim();
  return hl ? buildCompanyPhoneSet([hl]) : DEFAULT_COMPANY_PHONES;
};

function shortRefHash(seed) {
  return createHash('sha1').update(String(seed)).digest('hex').slice(0, 6).toUpperCase();
}

/** Dựng payload InboundLead gửi POST <erpBaseUrl>/api/webhooks/zalo-bot-leads. */
export function buildDraftLeadPayload(turn, ctx, details = {}) {
  const companyPhones = pickCompanyPhones(details, ctx, turn);
  const rawPhone =
    details.phone
    || extractPhone(turn?.text, companyPhones)
    || extractPhone(turn?.caption, companyPhones)
    || ctx?.customer?.phone
    || null;
  const channel = turn?.channel || (String(turn?.chatId || '').startsWith('web:') ? 'web-chat' : 'zalo');
  const threadId = String(turn?.convId || turn?.chatId || '');
  const turnKey = String(turn?.turnId || details.turnId || 'turn');
  return {
    source: 'zalo-bot',
    kind: 'draft_order',
    externalId: details.externalId || `cskh:${threadId}:${turnKey}`,
    phone: rawPhone,
    name: String(turn?.userName || ctx?.customer?.display_name || 'Khách tư vấn').trim(),
    note: String(details.note || turn?.text || turn?.caption || '').trim().slice(0, 500),
    externalCreatedAt: turn?.receivedAt || new Date().toISOString(),
    query: {
      channel,
      threadId,
      productName: details.productName ?? null,
      hscodeHint: details.hscodeHint ?? null,
      route: details.route ?? null,
      weightKg: details.weightKg ?? null,
      volumeCbm: details.volumeCbm ?? null,
      staffSummary: String(details.staffSummary || '').trim().slice(0, 500),
    },
  };
}

/** Gửi Đơn nháp sang erp-xnk (HTTP 409 { duplicate: true } là thành công idempotent). */
export async function submitDraftLead(payload, opts = {}) {
  const { erpLeadClient = null, log = null } = opts;
  if (erpLeadClient) {
    try {
      const fn = typeof erpLeadClient === 'function'
        ? erpLeadClient
        : erpLeadClient.createDraftOrder || erpLeadClient.submit;
      if (typeof fn === 'function') {
        const res = await fn.call(erpLeadClient, payload);
        return { ok: res?.ok !== false, duplicate: Boolean(res?.duplicate), data: res, payload };
      }
    } catch (e) {
      log?.error?.(`[cskh] erpLeadClient lỗi: ${redact(e?.message)}`);
      return { ok: false, error: 'erp-client-error', payload };
    }
  }

  const baseUrl = String(opts.erpBaseUrl ?? process.env.ERP_BASE_URL ?? '').trim().replace(/\/+$/, '');
  const token = String(opts.token ?? (process.env.ERP_ZALO_LEADS_TOKEN || process.env.ZALO_BOT_LEAD_TOKEN || '')).trim();
  const fetchFn = opts.fetchImpl ?? globalThis.fetch;
  if (!baseUrl || !token || typeof fetchFn !== 'function') {
    return { ok: true, mode: 'local-draft', duplicate: false, payload };
  }

  const url = `${baseUrl}/api/webhooks/zalo-bot-leads`;
  try {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 5000),
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (res.status === 409) {
      return { ok: true, status: 409, duplicate: Boolean(data?.duplicate ?? true), data, payload };
    }
    if (res.ok) {
      return { ok: true, status: res.status, duplicate: false, data, payload };
    }
    log?.error?.(`[cskh] gửi Đơn nháp thất bại status=${res.status}`);
    return { ok: false, status: res.status, error: 'erp-http-error', payload };
  } catch (e) {
    log?.error?.(`[cskh] lỗi kết nối erp-xnk: ${redact(e?.message)}`);
    return { ok: false, error: 'erp-network-error', payload };
  }
}

/** Tạo thẻ xác nhận + mã VietQR cho gói cố định / khóa học / nạp điểm (moneyCheck: true). */
export function buildVietQrCard(pkg, opts = {}) {
  const code = String(pkg?.maGoi || pkg?.code || 'GOI_OZ');
  const name = String(pkg?.ten || pkg?.name || 'Gói dịch vụ OZ');
  const amount = Number(pkg?.soTien ?? pkg?.hocPhi ?? pkg?.amountVnd ?? 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(`buildVietQrCard: số tiền không hợp lệ cho ${code}`);
  }
  const formattedAmount = formatVnd(amount);
  const convId = String(opts.convId || 'c');
  const turnId = String(opts.turnId || 't');
  const prefix = code.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() || 'OZ';
  const orderRef = `OZ${prefix}${shortRefHash(`${convId}:${turnId}:${code}`)}`;

  const cfg = opts.vietQrConfig || {};
  const bankId = String(cfg.bankId || '970422').trim();
  const accountNo = String(cfg.accountNo || 'OZPAY').trim();
  const template = String(cfg.template || 'compact2').trim();
  const baseUrl = String(cfg.baseUrl || 'https://img.vietqr.io/image').trim().replace(/\/+$/, '');
  const accountQuery = cfg.accountName ? `&accountName=${encodeURIComponent(cfg.accountName)}` : '';
  const qrUrl = `${baseUrl}/${encodeURIComponent(bankId)}-${encodeURIComponent(accountNo)}-${encodeURIComponent(template)}.png?amount=${amount}&addInfo=${encodeURIComponent(orderRef)}${accountQuery}`;

  const hotline = String(opts.hotline || cfg.hotline || DEFAULT_HOTLINE).trim() || DEFAULT_HOTLINE;
  const text = [
    '💳 THẺ XÁC NHẬN THANH TOÁN VIETQR',
    `• Gói dịch vụ: ${name}`,
    `• Số tiền niêm yết: ${formattedAmount}`,
    `• Mã đơn đối soát: ${orderRef}`,
    `• Link mã VietQR: ${qrUrl}`,
    `Anh/chị quét mã VietQR trên để thanh toán tự động (nội dung ${orderRef}). Cần xuất hóa đơn VAT hoặc xếp lịch trực tiếp cứ nhắn em hoặc gọi hotline ${hotline} ạ.`,
  ].join('\n');

  return {
    code,
    orderRef,
    amount,
    formattedAmount,
    qrUrl,
    text,
    evidence: [pkg, amount, formattedAmount],
  };
}
