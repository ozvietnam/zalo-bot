// Widget Chatbot Lễ Tân Đa Kênh OZ Việt Nam (Shadow DOM nhúng 1 dòng vào website).
(function () {
  if (typeof window === 'undefined' || window.__ozWebchatMounted) return;
  window.__ozWebchatMounted = true;

  const scriptEl = document.currentScript || document.querySelector('script[src*="webchat/widget.js"]');
  const endpoint = ((scriptEl && scriptEl.getAttribute('data-endpoint')) || window.location.origin).replace(/\/+$/, '');
  const KEY = 'oz_webchat_vid';
  const TOK_KEY = 'oz_webchat_tok';
  const genVid = () => {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return 'vis_' + Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
  };
  let visitorId = localStorage.getItem(KEY) || '';
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(visitorId)) { visitorId = genVid(); localStorage.setItem(KEY, visitorId); }
  let visitorToken = localStorage.getItem(TOK_KEY) || '';

  const host = document.createElement('div');
  host.id = 'oz-webchat-host';
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });

  const CSS = `
    :host{position:fixed;right:20px;bottom:20px;z-index:2147483000;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a}
    *{box-sizing:border-box}
    .fab{display:flex;align-items:center;gap:10px;background:linear-gradient(135deg,#0f2942,#1e4976);color:#fff;border:none;border-radius:999px;padding:12px 18px;font-size:14px;font-weight:600;cursor:pointer;box-shadow:0 12px 28px rgba(15,41,66,.35);transition:transform .15s}
    .fab:hover{transform:translateY(-2px)}
    .dot{width:10px;height:10px;border-radius:50%;background:#22c55e;box-shadow:0 0 0 3px rgba(34,197,94,.28)}
    .box{width:390px;max-width:calc(100vw - 24px);height:580px;max-height:calc(100vh - 90px);background:#fff;border-radius:18px;box-shadow:0 20px 50px rgba(15,23,42,.24);display:none;flex-direction:column;overflow:hidden;border:1px solid #e2e8f0}
    .box.open{display:flex}
    .hd{background:linear-gradient(135deg,#0f2942,#1b3b5c);color:#fff;padding:13px 14px;display:flex;align-items:center;justify-content:space-between;gap:8px}
    .hd-title{font-size:14px;font-weight:700;line-height:1.25}
    .hd-sub{font-size:11px;color:#cbd5e1;margin-top:2px}
    .hd-btns{display:flex;gap:6px}
    .icon-btn{background:rgba(255,255,255,.14);border:none;color:#fff;border-radius:8px;padding:5px 8px;font-size:12px;cursor:pointer}
    .icon-btn:hover{background:rgba(255,255,255,.25)}
    .banner{background:#fff7ed;color:#9a3412;font-size:12px;padding:7px 12px;border-bottom:1px solid #fed7aa;display:none;font-weight:600}
    .banner.show{display:block}
    .chips{display:flex;gap:6px;padding:8px 10px;overflow-x:auto;background:#f8fafc;border-bottom:1px solid #e2e8f0;scrollbar-width:none}
    .chip{flex:0 0 auto;background:#fff;border:1px solid #cbd5e1;color:#0f2942;border-radius:999px;padding:5px 10px;font-size:11.5px;cursor:pointer;white-space:nowrap}
    .chip:hover{border-color:#ea580c;color:#ea580c}
    .msgs{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:10px;background:#f8fafc}
    .row{display:flex;flex-direction:column;max-width:86%}
    .row.me{align-self:flex-end;align-items:flex-end}
    .row.bot,.row.staff{align-self:flex-start;align-items:flex-start}
    .who{font-size:10.5px;color:#64748b;margin:0 4px 3px}
    .bbl{padding:9px 12px;border-radius:14px;font-size:13.2px;line-height:1.45;white-space:pre-wrap;word-break:break-word}
    .row.me .bbl{background:#0f2942;color:#fff;border-bottom-right-radius:4px}
    .row.bot .bbl{background:#fff;color:#0f172a;border:1px solid #e2e8f0;border-bottom-left-radius:4px}
    .row.staff .bbl{background:#fff7ed;color:#7c2d12;border:1px solid #fdba74;border-bottom-left-radius:4px}
    .img-thumb{max-width:210px;border-radius:10px;margin-top:6px;border:1px solid rgba(255,255,255,.2)}
    .card{margin-top:6px;background:#fff;border:1.5px solid #0f2942;border-radius:12px;padding:10px;width:270px;box-shadow:0 4px 12px rgba(15,41,66,.08)}
    .card-hd{font-size:12px;font-weight:700;color:#0f2942;margin-bottom:6px;display:flex;justify-content:space-between}
    .card-qr{width:140px;height:140px;display:block;margin:8px auto;border-radius:8px;border:1px solid #e2e8f0;object-fit:contain;background:#fff}
    .badge{display:inline-block;margin-top:6px;background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;border-radius:8px;padding:4px 8px;font-size:11px;font-weight:600}
    .ft{padding:8px 10px;background:#fff;border-top:1px solid #e2e8f0;display:flex;flex-direction:column;gap:6px}
    .preview{display:none;align-items:center;justify-content:space-between;background:#f1f5f9;padding:4px 8px;border-radius:8px;font-size:11.5px}
    .preview.show{display:flex}
    .inp-row{display:flex;gap:6px;align-items:center}
    input[type=text]{flex:1;border:1px solid #cbd5e1;border-radius:10px;padding:8px 10px;font-size:13px;outline:none}
    input[type=text]:focus{border-color:#0f2942}
    .send-btn{background:#ea580c;color:#fff;border:none;border-radius:10px;padding:8px 13px;font-size:13px;font-weight:600;cursor:pointer}
    .cam-btn{background:#f1f5f9;border:1px solid #cbd5e1;border-radius:10px;padding:7px 9px;cursor:pointer;font-size:14px}
  `;

  const CHIPS = [
    ['👋 Chào lễ tân', 'Xin chào'],
    ['📦 Báo cước 25kg', 'Báo cước 25kg hàng gia dụng Quảng Châu về Hà Nội'],
    ['🔎 Tìm xưởng 1688', 'Hướng dẫn lọc xưởng uy tín trên 1688'],
    ['🤝 Ủy thác lô 8 tấn', 'Ủy thác nhập 8 tấn máy móc, số anh 0912345678'],
    ['🎓 Khóa học 1-1', 'Đăng ký khóa học nhập khẩu 1-1'],
    ['🛃 Tra mã HS', 'Tra mã HS máy xay sinh tố 350W 220V vỏ nhựa'],
  ];

  root.innerHTML = `<style>${CSS}</style>
    <button class="fab" id="fab"><span class="dot"></span><span>Lễ tân OZ · Tư vấn ngay</span></button>
    <div class="box" id="box">
      <div class="hd">
        <div><div class="hd-title">Lễ tân OZ Việt Nam</div><div class="hd-sub" id="sub">Tự động 24/7 · Nối tiếp nhân viên</div></div>
        <div class="hd-btns"><button class="icon-btn" id="resetBtn" title="Tạo phiên khách mới">Phiên mới</button><button class="icon-btn" id="closeBtn">✕</button></div>
      </div>
      <div class="banner" id="banner">🎧 Chuyên viên OZ đang trực tiếp hỗ trợ anh/chị</div>
      <div class="chips" id="chips"></div>
      <div class="msgs" id="msgs"></div>
      <form class="ft" id="form">
        <div class="preview" id="preview"><span id="previewName"></span><button type="button" class="icon-btn" style="color:#0f172a" id="clearImg">✕</button></div>
        <div class="inp-row">
          <input type="file" id="fileInp" accept="image/*" style="display:none">
          <button type="button" class="cam-btn" id="camBtn" title="Gửi ảnh hàng / giỏ 1688 / bill">📷</button>
          <input type="text" id="txt" placeholder="Nhập câu hỏi, mã HS hoặc SĐT..." autocomplete="off">
          <button type="submit" class="send-btn">Gửi</button>
        </div>
      </form>
    </div>`;

  const $ = (id) => root.getElementById(id);
  let es = null, roomState = 'bot', pendingPhoto = null, pendingPhotoName = '';
  const seenSig = new Map();

  function fallbackSvgQr(ref) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#fff"/><rect x="8" y="8" width="32" height="32" fill="none" stroke="#0f2942" stroke-width="6"/><rect x="17" y="17" width="14" height="14" fill="#0f2942"/><rect x="80" y="8" width="32" height="32" fill="none" stroke="#0f2942" stroke-width="6"/><rect x="89" y="17" width="14" height="14" fill="#0f2942"/><rect x="8" y="80" width="32" height="32" fill="none" stroke="#0f2942" stroke-width="6"/><rect x="17" y="89" width="14" height="14" fill="#0f2942"/><rect x="52" y="14" width="12" height="12" fill="#0f2942"/><rect x="48" y="48" width="24" height="24" fill="#ea580c"/><rect x="80" y="54" width="28" height="10" fill="#0f2942"/><rect x="56" y="84" width="18" height="24" fill="#0f2942"/><rect x="84" y="82" width="24" height="26" fill="#0f2942"/><text x="60" y="117" font-size="7" text-anchor="middle" fill="#64748b">${ref}</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function renderRichExtras(bbl, text) {
    if (text.includes('THẺ XÁC NHẬN THANH TOÁN VIETQR')) {
      const mAmt = /Số tiền niêm yết:\s*(.+)/.exec(text);
      const mRef = /Mã đơn đối soát:\s*([A-Z0-9]+)/.exec(text);
      const mUrl = /Link mã VietQR:\s*(https:\/\/[^\s]+)/.exec(text);
      const card = document.createElement('div');
      card.className = 'card';
      const hd = document.createElement('div');
      hd.className = 'card-hd';
      const hdL = document.createElement('span');
      hdL.textContent = '💳 VietQR Thanh Toán';
      const hdR = document.createElement('span');
      hdR.textContent = mAmt ? mAmt[1] : '';
      hd.append(hdL, hdR);
      card.appendChild(hd);
      const img = document.createElement('img');
      img.className = 'card-qr';
      img.alt = 'VietQR';
      img.src = mUrl ? mUrl[1] : fallbackSvgQr(mRef ? mRef[1] : 'OZPAY');
      img.onerror = () => { img.onerror = null; img.src = fallbackSvgQr(mRef ? mRef[1] : 'OZPAY'); };
      card.appendChild(img);
      const refDiv = document.createElement('div');
      refDiv.style.cssText = 'font-size:11px;text-align:center;color:#475569';
      refDiv.textContent = 'Nội dung CK: ' + (mRef ? mRef[1] : 'OZPAY');
      card.appendChild(refDiv);
      bbl.appendChild(card);
    }
    if (/Đơn nháp/i.test(text)) {
      const b = document.createElement('div');
      b.className = 'badge';
      b.textContent = '✅ Đã chuyển Đơn nháp sang Bàn Lễ Tân ERP';
      bbl.appendChild(b);
    }
  }

  function appendMsg(m, forceScroll = true) {
    const speaker = m.speaker === 'khach' ? 'me' : (m.speaker === 'nhan-vien' ? 'staff' : 'bot');
    const clean = String(m.text || '').replace(/^\[ảnh\]\s*\S+\s*/i, '');
    const sig = speaker + '|' + String(m.text || '').slice(0, 120);
    const prevAt = seenSig.get(sig);
    if (m.dedupe !== false && prevAt && (Date.now() - prevAt < 3000)) return;
    seenSig.set(sig, Date.now());

    const row = document.createElement('div');
    row.className = `row ${speaker}`;
    const who = document.createElement('div');
    who.className = 'who';
    who.textContent = speaker === 'me' ? 'Anh/Chị' : (speaker === 'staff' ? 'Chuyên viên OZ' : 'Lễ tân OZ');
    const bbl = document.createElement('div');
    bbl.className = 'bbl';
    bbl.textContent = clean || (m.photoPreview ? '📷 Đã gửi ảnh' : '');

    const mediaMatch = /((?:https?:\/\/[^\s]+)?\/api\/webchat\/media\/[a-f0-9]{24,40}\.[a-z]+)/.exec(String(m.text || ''));
    const imgSrc = m.photoPreview || (mediaMatch ? (mediaMatch[1].startsWith('http') ? mediaMatch[1] : endpoint + mediaMatch[1]) : '');
    if (imgSrc) {
      const img = document.createElement('img');
      img.className = 'img-thumb';
      img.src = imgSrc;
      bbl.appendChild(document.createElement('br'));
      bbl.appendChild(img);
    }
    if (speaker !== 'me') renderRichExtras(bbl, String(m.text || ''));
    row.append(who, bbl);
    $('msgs').appendChild(row);
    if (forceScroll) $('msgs').scrollTop = $('msgs').scrollHeight;
  }

  function setState(st) {
    roomState = st || 'bot';
    $('banner').classList.toggle('show', roomState === 'human');
    $('sub').textContent = roomState === 'human' ? '🎧 Chuyên viên đang trực tiếp chat' : 'Tự động 24/7 · Nối tiếp nhân viên';
  }

  let sessionReady = null;
  async function ensureSession(forceNew = false) {
    if (!forceNew && visitorToken) return visitorToken;
    if (!forceNew && sessionReady) return sessionReady;
    sessionReady = (async () => {
      try {
        const hdr = { 'Content-Type': 'application/json' };
        if (visitorToken) hdr['x-visitor-token'] = visitorToken;
        let res = await fetch(`${endpoint}/api/webchat/session`, { method: 'POST', headers: hdr, body: JSON.stringify({ visitorId }) });
        if (res.status === 403) {
          visitorId = genVid(); visitorToken = '';
          localStorage.setItem(KEY, visitorId); localStorage.removeItem(TOK_KEY);
          res = await fetch(`${endpoint}/api/webchat/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visitorId }) });
        }
        const j = await res.json().catch(() => null);
        if (j && j.ok && j.visitorToken) { visitorToken = j.visitorToken; localStorage.setItem(TOK_KEY, visitorToken); }
        return visitorToken;
      } finally {
        sessionReady = null;
      }
    })();
    return sessionReady;
  }

  async function loadHistory() {
    await ensureSession();
    const hdr = visitorToken ? { 'x-visitor-token': visitorToken } : {};
    const r = await fetch(`${endpoint}/api/webchat/messages?visitorId=${encodeURIComponent(visitorId)}`, { headers: hdr }).then((x) => x.json());
    if (!r.ok) return;
    $('msgs').innerHTML = '';
    seenSig.clear();
    setState(r.state);
    if (!r.messages.length) {
      appendMsg({ speaker: 'bot', text: 'Xin chào anh/chị! Em là Lễ tân OZ Việt Nam. Chọn gợi ý nhanh phía trên hoặc gõ câu hỏi để bắt đầu nhé.', dedupe: false }, false);
    } else {
      for (const m of r.messages) appendMsg({ ...m, dedupe: false }, false);
    }
    $('msgs').scrollTop = $('msgs').scrollHeight;
  }

  async function connectStream() {
    await ensureSession();
    if (es) es.close();
    const tokQ = visitorToken ? `&token=${encodeURIComponent(visitorToken)}` : '';
    es = new EventSource(`${endpoint}/api/webchat/stream?visitorId=${encodeURIComponent(visitorId)}${tokQ}`);
    es.addEventListener('message', (ev) => {
      try {
        const d = JSON.parse(ev.data);
        appendMsg(d, true);
        window.dispatchEvent(new CustomEvent('oz-webchat-sync', { detail: { visitorId } }));
      } catch {}
    });
    es.addEventListener('state', (ev) => { try { setState(JSON.parse(ev.data).state); } catch {} });
  }

  async function sendTextOrPhoto(textVal) {
    const text = String(textVal || '').trim();
    if (!text && !pendingPhoto) return;
    await ensureSession();
    const photoDataUrl = pendingPhoto;
    pendingPhoto = null; pendingPhotoName = '';
    $('preview').classList.remove('show');
    $('txt').value = '';
    appendMsg({ speaker: 'khach', text: text || '📷 Ảnh đính kèm', photoPreview: photoDataUrl, dedupe: false });
    const hdr = { 'Content-Type': 'application/json' };
    if (visitorToken) hdr['x-visitor-token'] = visitorToken;
    await fetch(`${endpoint}/api/webchat/messages`, {
      method: 'POST',
      headers: hdr,
      body: JSON.stringify({ visitorId, text, photoDataUrl, pageUrl: window.location.href }),
    });
    setTimeout(() => window.dispatchEvent(new CustomEvent('oz-webchat-sync', { detail: { visitorId } })), 400);
  }

  for (const [label, prompt] of CHIPS) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = label;
    b.onclick = () => sendTextOrPhoto(prompt);
    $('chips').appendChild(b);
  }

  function openWidget(prefill) {
    $('box').classList.add('open');
    $('fab').style.display = 'none';
    loadHistory();
    if (!es) connectStream();
    if (prefill) sendTextOrPhoto(prefill);
  }

  $('fab').onclick = () => openWidget();
  $('closeBtn').onclick = () => { $('box').classList.remove('open'); $('fab').style.display = 'flex'; };
  $('resetBtn').onclick = () => {
    visitorId = genVid();
    visitorToken = '';
    localStorage.setItem(KEY, visitorId);
    localStorage.removeItem(TOK_KEY);
    void connectStream();
    void loadHistory();
    window.dispatchEvent(new CustomEvent('oz-webchat-sync', { detail: { visitorId } }));
  };
  $('camBtn').onclick = () => $('fileInp').click();
  $('clearImg').onclick = () => { pendingPhoto = null; pendingPhotoName = ''; $('preview').classList.remove('show'); };
  $('fileInp').onchange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { pendingPhoto = String(reader.result); pendingPhotoName = file.name; $('previewName').textContent = '📷 ' + file.name; $('preview').classList.add('show'); };
    reader.readAsDataURL(file);
    e.target.value = '';
  };
  $('form').onsubmit = (e) => { e.preventDefault(); sendTextOrPhoto($('txt').value); };
  window.addEventListener('oz-webchat-open', (ev) => openWidget(ev.detail && ev.detail.prompt));
  window.__ozWebchat = { open: openWidget, getVisitorId: () => visitorId };
})();
