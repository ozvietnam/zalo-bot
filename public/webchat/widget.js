// Widget Chatbot Lễ Tân Đa Kênh OZ Việt Nam (Shadow DOM nhúng 1 dòng vào website).
(function () {
  if (typeof window === 'undefined' || window.__ozWebchatMounted) return;
  window.__ozWebchatMounted = true;

  const scriptEl = document.currentScript || document.querySelector('script[src*="webchat/widget.js"]');
  const endpoint = ((scriptEl && scriptEl.getAttribute('data-endpoint')) || window.location.origin).replace(/\/+$/, '');
  const KEY = 'oz_webchat_vid', TOK_KEY = 'oz_webchat_tok', ATTR_KEY = 'oz_webchat_attr';
  const genVid = () => { const a = new Uint8Array(16); crypto.getRandomValues(a); return 'vis_' + Array.from(a, (b) => b.toString(16).padStart(2, '0')).join(''); };
  let visitorId = localStorage.getItem(KEY) || '';
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(visitorId)) { visitorId = genVid(); localStorage.setItem(KEY, visitorId); }
  let visitorToken = localStorage.getItem(TOK_KEY) || '';
  function getLandingAttr() {
    try { const c = typeof sessionStorage !== 'undefined' && sessionStorage.getItem(ATTR_KEY); if (c) return JSON.parse(c); } catch {}
    const out = {};
    try {
      const u = new URL(window.location.href);
      for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid', 'ttclid', 'ctwa_clid', 'ref']) {
        const v = u.searchParams.get(k); if (v) out[k] = v.slice(0, 400);
      }
      out.landingUrl = String(window.location.href || '').slice(0, 400);
    } catch {}
    if (document.referrer) out.referrer = String(document.referrer).slice(0, 400);
    try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(ATTR_KEY, JSON.stringify(out)); } catch {}
    return out;
  }
  getLandingAttr();

  const host = document.createElement('div');
  host.id = 'oz-webchat-host';
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });

  const CSS = `:host{position:fixed;right:20px;bottom:20px;z-index:2147483000;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a}*{box-sizing:border-box}
    .fab{display:flex;align-items:center;gap:10px;background:linear-gradient(135deg,#0f2942,#1e4976);color:#fff;border:none;border-radius:999px;padding:12px 18px;font-size:14px;font-weight:600;cursor:pointer;box-shadow:0 12px 28px rgba(15,41,66,.35);transition:transform .15s}.fab:hover{transform:translateY(-2px)}.dot{width:10px;height:10px;border-radius:50%;background:#22c55e;box-shadow:0 0 0 3px rgba(34,197,94,.28)}
    .box{width:390px;max-width:calc(100vw - 24px);height:580px;max-height:calc(100dvh - 90px);background:#fff;border-radius:18px;box-shadow:0 20px 50px rgba(15,23,42,.24);display:none;flex-direction:column;overflow:hidden;border:1px solid #e2e8f0}.box.open{display:flex}
    .hd{background:linear-gradient(135deg,#0f2942,#1b3b5c);color:#fff;padding:13px 14px;display:flex;align-items:center;justify-content:space-between;gap:8px}.hd-title{font-size:14px;font-weight:700;line-height:1.25}.hd-sub{font-size:11px;color:#cbd5e1;margin-top:2px}.hd-btns{display:flex;gap:6px}
    .icon-btn{background:rgba(255,255,255,.14);border:none;color:#fff;border-radius:8px;padding:5px 8px;font-size:12px;cursor:pointer}.icon-btn:hover{background:rgba(255,255,255,.25)}
    .banner{background:#fff7ed;color:#9a3412;font-size:12px;padding:7px 12px;border-bottom:1px solid #fed7aa;display:none;font-weight:600}.err-box{background:#fef2f2;color:#991b1b;font-size:12px;padding:7px 12px;border-bottom:1px solid #fecaca;display:none;font-weight:600;line-height:1.4}.banner.show,.err-box.show{display:block}
    .chips{display:flex;gap:6px;padding:8px 10px;overflow-x:auto;background:#f8fafc;border-bottom:1px solid #e2e8f0;scrollbar-width:none}.chip{flex:0 0 auto;background:#fff;border:1px solid #cbd5e1;color:#0f2942;border-radius:999px;padding:5px 10px;font-size:11.5px;cursor:pointer;white-space:nowrap}.chip:hover{border-color:#ea580c;color:#ea580c}.chip:disabled{opacity:.55;cursor:not-allowed}
    .msgs{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:10px;background:#f8fafc}.welcome-note{background:#fff;color:#334155;border:1px dashed #cbd5e1;border-radius:12px;padding:10px 12px;font-size:13px;line-height:1.45}
    .row,.typing-row{display:flex;flex-direction:column;max-width:86%}.row.me{align-self:flex-end;align-items:flex-end}.row.bot,.row.staff,.typing-row{align-self:flex-start;align-items:flex-start}
    .who{font-size:10.5px;color:#64748b;margin:0 4px 3px}.bbl{padding:9px 12px;border-radius:14px;font-size:13.2px;line-height:1.45;white-space:pre-wrap;word-break:break-word}
    .row.me .bbl{background:#0f2942;color:#fff;border-bottom-right-radius:4px}.row.bot .bbl,.typing-row .bbl{background:#fff;color:#0f172a;border:1px solid #e2e8f0;border-bottom-left-radius:4px}.typing-row .bbl{color:#475569;font-style:italic}.row.staff .bbl{background:#fff7ed;color:#7c2d12;border:1px solid #fdba74;border-bottom-left-radius:4px}
    .img-thumb{max-width:210px;border-radius:10px;margin-top:6px;border:1px solid rgba(255,255,255,.2)}.card{margin-top:6px;background:#fff;border:1.5px solid #0f2942;border-radius:12px;padding:10px;width:270px;max-width:100%;box-shadow:0 4px 12px rgba(15,41,66,.08)}
    .card-hd{font-size:12px;font-weight:700;color:#0f2942;margin-bottom:6px;display:flex;justify-content:space-between}.card-qr{width:140px;height:140px;display:block;margin:8px auto;border-radius:8px;border:1px solid #e2e8f0;object-fit:contain;background:#fff}.badge{display:inline-block;margin-top:6px;background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;border-radius:8px;padding:4px 8px;font-size:11px;font-weight:600}
    .ft{padding:8px 10px;background:#fff;border-top:1px solid #e2e8f0;display:flex;flex-direction:column;gap:6px}.preview{display:none;align-items:center;justify-content:space-between;background:#f1f5f9;padding:4px 8px;border-radius:8px;font-size:11.5px}.preview.show{display:flex}
    .inp-row{display:flex;gap:6px;align-items:center}input[type=text]{flex:1;min-width:0;border:1px solid #cbd5e1;border-radius:10px;padding:8px 10px;font-size:13px;outline:none}input[type=text]:focus{border-color:#0f2942}
    .send-btn{background:#ea580c;color:#fff;border:none;border-radius:10px;padding:8px 13px;font-size:13px;font-weight:600;cursor:pointer;flex-shrink:0}.send-btn:disabled{opacity:.6;cursor:not-allowed}.cam-btn{background:#f1f5f9;border:1px solid #cbd5e1;border-radius:10px;padding:7px 9px;cursor:pointer;font-size:14px;flex-shrink:0}
    @media (max-width:640px){:host{right:12px;bottom:14px}.fab{padding:11px 16px;font-size:13.5px;max-width:calc(100vw - 24px)}.box{width:calc(100vw - 24px);height:min(560px,calc(100dvh - 84px));max-height:calc(100dvh - 84px);border-radius:16px}input[type=text]{font-size:16px}}`;

  const CHIPS = [['👋 Chào lễ tân', 'Xin chào'], ['📦 Báo cước 25kg', 'Báo cước 25kg hàng gia dụng Quảng Châu về Hà Nội'], ['🔎 Tìm xưởng 1688', 'Hướng dẫn lọc xưởng uy tín trên 1688'], ['🤝 Ủy thác lô 8 tấn', 'Tôi cần tư vấn quy trình & biểu phí ủy thác nhập khẩu chính ngạch lô 8 tấn máy móc'], ['🎓 Khóa học 1-1', 'Đăng ký khóa học nhập khẩu 1-1'], ['🛃 Tra mã HS', 'Tra mã HS máy xay sinh tố 350W 220V vỏ nhựa']];

  root.innerHTML = `<style>${CSS}</style>
    <button class="fab" id="fab"><span class="dot"></span><span>Lễ tân OZ · Tư vấn ngay</span></button>
    <div class="box" id="box">
      <div class="hd">
        <div><div class="hd-title">Lễ tân OZ Việt Nam</div><div class="hd-sub" id="sub">Tự động 24/7 · Nối tiếp nhân viên</div></div>
        <div class="hd-btns"><button class="icon-btn" id="resetBtn" title="Tạo phiên khách mới">Phiên mới</button><button class="icon-btn" id="closeBtn">✕</button></div>
      </div>
      <div class="banner" id="banner">🎧 Chuyên viên OZ đang trực tiếp hỗ trợ anh/chị</div>
      <div class="err-box" id="errBox" role="alert"></div>
      <div class="chips" id="chips"></div>
      <div class="msgs" id="msgs"><div class="welcome-note" id="welcomeNote">Xin chào anh/chị! Em là Lễ tân OZ Việt Nam. Chọn gợi ý nhanh phía trên hoặc gõ câu hỏi để bắt đầu nhé.</div></div>
      <form class="ft" id="form">
        <div class="preview" id="preview"><span id="previewName"></span><button type="button" class="icon-btn" style="color:#0f172a" id="clearImg">✕</button></div>
        <div class="inp-row"><input type="file" id="fileInp" accept="image/*" style="display:none"><button type="button" class="cam-btn" id="camBtn" title="Gửi ảnh hàng / giỏ 1688 / bill">📷</button><input type="text" id="txt" placeholder="Nhập câu hỏi, mã HS hoặc SĐT..." autocomplete="off"><button type="submit" class="send-btn" id="sendBtn">Gửi</button></div>
      </form>
    </div>`;

  const $ = (id) => root.getElementById(id);
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; };
  const welcomeEl = $('welcomeNote');
  let es = null, pendingPhoto = null, typingTimer = null, sending = false, initLoad = null, sessionReady = null;
  const seenSig = new Map();

  function fallbackSvgQr(ref) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#fff"/><rect x="8" y="8" width="32" height="32" fill="none" stroke="#0f2942" stroke-width="6"/><rect x="17" y="17" width="14" height="14" fill="#0f2942"/><rect x="80" y="8" width="32" height="32" fill="none" stroke="#0f2942" stroke-width="6"/><rect x="89" y="17" width="14" height="14" fill="#0f2942"/><rect x="8" y="80" width="32" height="32" fill="none" stroke="#0f2942" stroke-width="6"/><rect x="17" y="89" width="14" height="14" fill="#0f2942"/><rect x="52" y="14" width="12" height="12" fill="#0f2942"/><rect x="48" y="48" width="24" height="24" fill="#ea580c"/><rect x="80" y="54" width="28" height="10" fill="#0f2942"/><rect x="56" y="84" width="18" height="24" fill="#0f2942"/><rect x="84" y="82" width="24" height="26" fill="#0f2942"/><text x="60" y="117" font-size="7" text-anchor="middle" fill="#64748b">${ref}</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  const ALLOWED_QR_HOSTS = new Set(['img.vietqr.io', 'api.vietqr.io']);
  const isOzHost = (h) => h === 'uythacnhapkhau.com' || h.endsWith('.uythacnhapkhau.com');
  const isSafeQrUrl = (raw) => { try { const u = new URL(raw), h = u.hostname.toLowerCase(); return u.protocol === 'https:' && !u.username && !u.password && (ALLOWED_QR_HOSTS.has(h) || isOzHost(h)); } catch { return false; } };
  const isSafeMediaCand = (cand) => {
    if (!cand) return false;
    const re = /^\/api\/webchat\/media\/[a-f0-9]{24}\.(?:png|jpg|jpeg|webp|gif)(?:[?#]|$)/i;
    if (re.test(cand)) return true;
    try { const u = new URL(cand), h = u.hostname.toLowerCase().replace(/\.+$/, ''); let ep = ''; try { ep = new URL(endpoint, window.location?.origin).origin; } catch {} return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password && re.test(u.pathname) && ((ep && u.origin === ep) || h === '127.0.0.1' || h === 'localhost' || isOzHost(h)); } catch { return false; }
  };
  function renderRichExtras(bbl, text) {
    if (text.includes('THẺ XÁC NHẬN THANH TOÁN VIETQR')) {
      const mAmt = /Số tiền niêm yết:\s*(.+)/.exec(text), mRef = /Mã đơn đối soát:\s*([A-Z0-9]+)/.exec(text), mUrl = /Link mã VietQR:\s*(https:\/\/[^\s]+)/.exec(text);
      const card = el('div', 'card'), hd = el('div', 'card-hd'), img = el('img', 'card-qr'), refDiv = el('div', '', 'Nội dung CK: ' + (mRef ? mRef[1] : 'OZPAY'));
      hd.append(el('span', '', '💳 VietQR Thanh Toán'), el('span', '', mAmt ? mAmt[1] : ''));
      img.alt = 'VietQR';
      img.src = (mUrl && isSafeQrUrl(mUrl[1])) ? mUrl[1] : fallbackSvgQr(mRef ? mRef[1] : 'OZPAY');
      img.onerror = () => { img.onerror = null; img.src = fallbackSvgQr(mRef ? mRef[1] : 'OZPAY'); };
      refDiv.style.cssText = 'font-size:11px;text-align:center;color:#475569';
      card.append(hd, img, refDiv);
      bbl.appendChild(card);
    }
    if (/Đơn nháp/i.test(text)) bbl.appendChild(el('div', 'badge', '✅ Đã chuyển Đơn nháp sang Bàn Lễ Tân ERP'));
  }

  const showErr = (msg) => { const b = $('errBox'); b.textContent = msg; b.classList.add('show'); };
  const clearErr = () => { const b = $('errBox'); b.textContent = ''; b.classList.remove('show'); };
  function fmtErr(status, code) {
    if (status === 403) return 'Phiên trò chuyện hết hạn hoặc không hợp lệ (403). Vui lòng bấm "Phiên mới" rồi thử lại.';
    if (status === 429) return 'Anh/chị gửi hơi nhanh (429). Vui lòng chờ ít giây rồi thử lại giúp em nhé.';
    if (status >= 500) return `Máy chủ Lễ tân đang bận (${status}). Vui lòng thử lại sau giây lát.`;
    if (status) return `Không gửi được yêu cầu (${status}${code ? ': ' + code : ''}).`;
    return `Lỗi kết nối máy chủ Lễ tân${code ? ' (' + code + ')' : ''}. Vui lòng kiểm tra mạng và thử lại.`;
  }
  const hideTyping = () => { clearTimeout(typingTimer); typingTimer = null; const n = $('typingRow'); if (n) n.remove(); };
  function showTyping() {
    hideTyping();
    const row = el('div', 'typing-row'); row.id = 'typingRow';
    row.append(el('div', 'who', 'Lễ tân OZ'), el('div', 'bbl', 'Lễ tân OZ đang soạn trả lời...'));
    $('msgs').appendChild(row);
    $('msgs').scrollTop = $('msgs').scrollHeight;
    typingTimer = setTimeout(hideTyping, 25000);
  }

  function appendMsg(m, forceScroll = true) {
    const speaker = m.speaker === 'khach' ? 'me' : (m.speaker === 'nhan-vien' ? 'staff' : 'bot');
    const clean = String(m.text || '').replace(/^\[ảnh\]\s*\S+\s*/i, '');
    const sig = speaker + '|' + String(m.text || '').slice(0, 120), prevAt = seenSig.get(sig);
    if (m.dedupe !== false && prevAt && (Date.now() - prevAt < 3000)) return;
    seenSig.set(sig, Date.now());
    welcomeEl.style.display = 'none';

    const row = el('div', `row ${speaker}`);
    const who = el('div', 'who', speaker === 'me' ? 'Anh/Chị' : (speaker === 'staff' ? 'Chuyên viên OZ' : 'Lễ tân OZ'));
    const rawText = String(m.text || '');
    const mediaMatch = /(?:^|\s)((?:https?:\/\/[^\s/]+)?\/api\/webchat\/media\/[a-f0-9]{24,40}\.[a-z]+)(?=$|\s)/.exec(rawText);
    const cand = mediaMatch && isSafeMediaCand(mediaMatch[1]) ? mediaMatch[1] : '';
    const imgSrc = m.photoPreview || (cand ? (cand.startsWith('http') ? cand : endpoint + cand) : '');
    const bbl = el('div', 'bbl', imgSrc ? (clean || (m.photoPreview ? '📷 Đã gửi ảnh' : '')) : rawText);
    if (imgSrc) { const img = el('img', 'img-thumb'); img.src = imgSrc; bbl.append(document.createElement('br'), img); }
    if (speaker !== 'me') renderRichExtras(bbl, String(m.text || ''));
    row.append(who, bbl);
    $('msgs').appendChild(row);
    const typ = $('typingRow');
    if (typ) $('msgs').appendChild(typ);
    if (forceScroll) $('msgs').scrollTop = $('msgs').scrollHeight;
  }

  function setState(st) {
    const human = (st || 'bot') === 'human';
    $('banner').classList.toggle('show', human);
    $('sub').textContent = human ? '🎧 Chuyên viên đang trực tiếp chat' : 'Tự động 24/7 · Nối tiếp nhân viên';
  }

  async function ensureSession(forceNew = false) {
    if (!forceNew && visitorToken) return visitorToken;
    if (!forceNew && sessionReady) return sessionReady;
    const task = (async () => {
      const prevVid = visitorId, prevTok = visitorToken;
      const authTok = visitorToken || prevTok;
      if (forceNew) { visitorToken = ''; localStorage.removeItem(TOK_KEY); }
      const hdr = { 'Content-Type': 'application/json', ...(authTok ? { 'x-visitor-token': authTok } : {}) };
      const attribution = getLandingAttr();
      let res = await fetch(`${endpoint}/api/webchat/session`, { method: 'POST', credentials: 'include', headers: hdr, body: JSON.stringify({ visitorId, attribution }) });
      if (res.status === 403) {
        visitorId = genVid(); visitorToken = ''; localStorage.setItem(KEY, visitorId); localStorage.removeItem(TOK_KEY);
        res = await fetch(`${endpoint}/api/webchat/session`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visitorId, attribution }) });
      }
      const j = await res.json().catch(() => null);
      if (!res.ok || !j || !j.ok || !j.visitorToken) {
        const err = new Error((j && j.error) || `HTTP ${res.status}`); err.status = res.status;
        showErr(fmtErr(res.status, j && j.error)); throw err;
      }
      visitorToken = j.visitorToken; localStorage.setItem(TOK_KEY, visitorToken);
      if (es && (prevVid !== visitorId || prevTok !== visitorToken)) void connectStream();
      return visitorToken;
    })();
    sessionReady = task;
    try { return await task; } finally { if (sessionReady === task) sessionReady = null; }
  }

  async function apiJson(buildReq) {
    try {
      await ensureSession();
      let [url, init] = buildReq(), res = await fetch(url, init);
      if (res.status === 403) { await ensureSession(true); [url, init] = buildReq(); res = await fetch(url, init); }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || !data.ok) { showErr(fmtErr(res.status, data && data.error)); return null; }
      clearErr();
      return data;
    } catch (e) { showErr(fmtErr(e && e.status, e && e.message)); return null; }
  }

  async function loadHistory() {
    hideTyping();
    const r = await apiJson(() => [`${endpoint}/api/webchat/messages?visitorId=${encodeURIComponent(visitorId)}`, { credentials: 'include', headers: visitorToken ? { 'x-visitor-token': visitorToken } : {} }]);
    if (!r) return false;
    $('msgs').replaceChildren(welcomeEl);
    seenSig.clear();
    setState(r.state);
    welcomeEl.style.display = r.messages.length ? 'none' : 'block';
    for (const m of r.messages) appendMsg({ ...m, dedupe: false }, false);
    $('msgs').scrollTop = $('msgs').scrollHeight;
    return true;
  }

  async function connectStream() {
    try {
      await ensureSession();
      if (es) es.close();
      const tokQ = visitorToken ? `&token=${encodeURIComponent(visitorToken)}` : '';
      const curEs = new EventSource(`${endpoint}/api/webchat/stream?visitorId=${encodeURIComponent(visitorId)}${tokQ}`, { withCredentials: true });
      es = curEs;
      let opened = false;
      curEs.onopen = () => { opened = true; clearErr(); };
      curEs.onerror = () => {
        if (es === curEs) { curEs.close(); es = null; }
        hideTyping();
        if (!opened) showErr('Mất kết nối luồng trực tiếp tới Lễ tân. Vui lòng thử gửi lại hoặc bấm "Phiên mới".');
      };
      curEs.addEventListener('message', (ev) => {
        opened = true;
        try { const d = JSON.parse(ev.data); if (d.speaker !== 'khach') hideTyping(); appendMsg(d, true); window.dispatchEvent(new CustomEvent('oz-webchat-sync', { detail: { visitorId } })); } catch {}
      });
      curEs.addEventListener('state', (ev) => { opened = true; try { setState(JSON.parse(ev.data).state); } catch {} });
    } catch (e) { showErr(fmtErr(e && e.status, e && e.message)); }
  }

  const setSending = (busy) => { sending = busy; $('sendBtn').disabled = busy; root.querySelectorAll('.chip').forEach((c) => { c.disabled = busy; }); };
  async function sendTextOrPhoto(textVal, fromInput = false) {
    const text = String(textVal || '').trim();
    if ((!text && !pendingPhoto) || sending) return;
    setSending(true);
    const photoDataUrl = pendingPhoto;
    try {
      const j = await apiJson(() => [`${endpoint}/api/webchat/messages`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...(visitorToken ? { 'x-visitor-token': visitorToken } : {}) },
        body: JSON.stringify({ visitorId, text, photoDataUrl, pageUrl: window.location.href }),
      }]);
      if (!j) return;
      if (j.visitorToken) { visitorToken = j.visitorToken; localStorage.setItem(TOK_KEY, visitorToken); }
      pendingPhoto = null; $('preview').classList.remove('show');
      if (fromInput) $('txt').value = '';
      appendMsg({ speaker: 'khach', text: text || '📷 Ảnh đính kèm', photoPreview: photoDataUrl, dedupe: false });
      showTyping();
      if (!es) void connectStream();
      setTimeout(() => window.dispatchEvent(new CustomEvent('oz-webchat-sync', { detail: { visitorId } })), 400);
    } finally { setSending(false); }
  }

  for (const [label, prompt] of CHIPS) {
    const b = el('button', 'chip', label); b.type = 'button'; b.onclick = () => sendTextOrPhoto(prompt); $('chips').appendChild(b);
  }

  async function openWidget(prefill) {
    const wasOpen = $('box').classList.contains('open');
    $('box').classList.add('open'); $('fab').style.display = 'none';
    if (!wasOpen || !initLoad) initLoad = loadHistory();
    if ((await initLoad) && !es) void connectStream();
    if (prefill) await sendTextOrPhoto(prefill);
  }

  $('fab').onclick = () => openWidget();
  $('closeBtn').onclick = () => { $('box').classList.remove('open'); $('fab').style.display = 'flex'; };
  $('resetBtn').onclick = async () => {
    hideTyping(); clearErr();
    visitorId = genVid(); visitorToken = ''; localStorage.setItem(KEY, visitorId); localStorage.removeItem(TOK_KEY);
    if (es) { es.close(); es = null; }
    initLoad = loadHistory();
    if (await initLoad) void connectStream();
    window.dispatchEvent(new CustomEvent('oz-webchat-sync', { detail: { visitorId } }));
  };
  $('camBtn').onclick = () => $('fileInp').click();
  $('clearImg').onclick = () => { pendingPhoto = null; $('preview').classList.remove('show'); };
  $('fileInp').onchange = (e) => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { pendingPhoto = String(reader.result); $('previewName').textContent = '📷 ' + file.name; $('preview').classList.add('show'); };
    reader.readAsDataURL(file); e.target.value = '';
  };
  $('form').onsubmit = (e) => { e.preventDefault(); sendTextOrPhoto($('txt').value, true); };
  window.addEventListener('oz-webchat-open', (ev) => openWidget(ev.detail && ev.detail.prompt));
  window.__ozWebchat = { open: openWidget, getVisitorId: () => visitorId };
})();
