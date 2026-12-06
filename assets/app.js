(function () {
  const C = window.SITE_CONFIG;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const form = $('#bookingForm');
  let taken = [];          // [{date, time, service}]
  let lastBooking = null;

  /* ---------- Bangladesh Standard Time helpers (UTC+6, no DST) ---------- */
  const BST_OFFSET = 6 * 60 * 60 * 1000;
  const bstNow = () => new Date(Date.now() + BST_OFFSET);            // read with getUTC*
  const ymd = d => d.toISOString().slice(0, 10);
  const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const fmt12 = min => { let h = Math.floor(min / 60), m = min % 60; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${h}:${String(m).padStart(2, '0')} ${ap}`; };
  const hhmm = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const longDate = s => parseYmd(s).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  /* ---------- bank details with per-line copy ---------- */
  function renderBank() {
    const rows = C.BANK.filter(r => r.value && r.value.trim());
    const mob = (C.MOBILE_PAY || []).filter(m => m.number);
    const row = (label, value, cls = '') => `<div class="bank-row ${cls}"><div><small>${esc(label)}</small><b>${esc(value)}</b></div>
        <button type="button" class="copy" data-copy="${esc(value)}" aria-label="Copy ${esc(label)}">Copy</button></div>`;
    $$('[data-bank]').forEach(box => {
      if (!rows.length && !mob.length) { box.innerHTML = '<div class="bank-missing">Payment details will be shared on WhatsApp.</div>'; return; }
      let h = '';
      let n = 0;
      mob.forEach(m => {
        h += `<div class="pay-h"><span class="logo-bk" style="background:${esc(m.color || '#e2136e')}">${esc(m.name)}</span> Option ${++n} · ${esc(m.name)} (${esc(m.type)})</div>`
          + row(`${m.name} number · ${m.type}`, m.number, 'bkash');
      });
      if (rows.length) h += `<div class="pay-h"><span class="logo-bank">BANK</span> ${n ? `Option ${++n} · ` : ''}Bank transfer</div>`
        + rows.map(r => row(r.label, r.value)).join('');
      box.innerHTML = h;
    });
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-copy]'); if (!b) return;
    const text = b.getAttribute('data-copy');
    try { await navigator.clipboard.writeText(text); }
    catch { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
    b.textContent = 'Copied ✓'; b.classList.add('done'); toast('Copied: ' + text);
    setTimeout(() => { b.textContent = 'Copy'; b.classList.remove('done'); }, 1600);
  });
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 1800); }
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  /* ---------- date + slots (one picker, or three for the package) ---------- */
  const tomorrow = bstNow(); tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const maxD = bstNow(); maxD.setUTCDate(maxD.getUTCDate() + C.BOOK_AHEAD_DAYS);
  const MIN_D = ymd(tomorrow), MAX_D = ymd(maxD);
  const COMBO_SESSIONS = ['CV', 'SOP', 'Professor email'];
  let pickers = [];

  // topic (cv / sop / combo) + format (batch / individual) → service key
  function service() {
    const t = $('input[name=topic]:checked'), f = $('input[name=format]:checked');
    if (!t) return null;
    if (t.value === 'combo') return 'combo';
    if (!f) return null;
    return t.value === 'cv' ? f.value : (f.value === 'batch' ? 'sopBatch' : 'sopIndividual');
  }
  function svcByName(n) {
    return Object.values(C.SERVICES).find(x => x.name === n)
      || Object.values(C.SERVICES).find(x => String(n).startsWith(x.name))
      || C.SERVICES[(C.LEGACY_NAMES || {})[n]] || null;
  }
  function minutesOf(n) { const s = svcByName(n); return s ? s.minutes : 60; }

  function makePicker(i, label) {
    const w = document.createElement('div');
    w.className = 'picker';
    w.innerHTML = `${label ? `<h4 class="pk-h"><span>Session ${i + 1}</span>${esc(label)}</h4>` : ''}
      <div class="row2">
        <label>Appointment date <span class="req">*</span><input type="date" class="pk-date" min="${MIN_D}" max="${MAX_D}"></label>
        <div class="hint pk-hint">Choose a service and date to see open times.</div>
      </div>
      <div class="slots pk-slots" role="radiogroup" aria-label="Available start times"></div>`;
    const p = { w, date: $('.pk-date', w), hint: $('.pk-hint', w), slots: $('.pk-slots', w), time: '' };
    p.date.addEventListener('change', () => { p.time = ''; p.date.classList.remove('invalid'); renderSlots(); });
    p.slots.addEventListener('click', e => {
      const b = e.target.closest('.slot'); if (!b || b.disabled) return;
      p.time = b.dataset.t; p.slots.classList.remove('invalid'); renderSlots();
    });
    return p;
  }
  function buildPickers() {
    const combo = service() === 'combo', want = combo ? COMBO_SESSIONS.length : 1;
    const box = $('#pickers');
    if (pickers.length === want && box.dataset.combo === String(combo)) return;
    const keep = pickers[0] ? { d: pickers[0].date.value, t: pickers[0].time } : null;
    box.innerHTML = ''; box.dataset.combo = String(combo);
    pickers = [];
    for (let i = 0; i < want; i++) {
      const p = makePicker(i, combo ? COMBO_SESSIONS[i] : '');
      box.appendChild(p.w); pickers.push(p);
    }
    if (keep) { pickers[0].date.value = keep.d; pickers[0].time = keep.t; }
    $('#comboTimes').hidden = !combo;
  }
  function syncPickers() {
    const t = $('input[name=topic]:checked'), combo = t && t.value === 'combo';
    $('#formatPick').hidden = !!combo; $('#comboNote').hidden = !combo;
    buildPickers();
  }

  function renderPicker(p, idx) {
    const box = p.slots, hint = p.hint, svc = service(), d = p.date.value;
    box.innerHTML = '';
    if (!svc || !d) { p.time = ''; hint.textContent = !svc ? ($('input[name=topic]:checked') ? 'Choose Batch or Individual first.' : 'Choose a service first.') : 'Choose a date to see open times.'; return; }
    if (d < MIN_D || d > MAX_D) { p.time = ''; hint.textContent = 'Please choose a date between tomorrow and the next ' + C.BOOK_AHEAD_DAYS + ' days.'; return; }
    const dow = parseYmd(d).getUTCDay(), weekend = dow === 0 || dow === 6;
    const S = C.SERVICES[svc], isBatch = S.batch, myName = S.name;
    if (isBatch && !C.BATCH.days.includes(dow)) {
      p.time = ''; hint.textContent = `${longDate(d)} · Batch sessions run on Sunday nights only (5 PM – 8 PM). Please pick a Sunday.`; return;
    }
    const wins = isBatch ? C.BATCH.windows : (weekend ? C.WINDOWS.weekend : C.WINDOWS.weekday), len = S.minutes;
    const step = isBatch ? C.BATCH.step : C.SLOT_STEP_MIN;
    const busy = taken.filter(t => t.date === d).map(t => [toMin(t.time), toMin(t.time) + minutesOf(t.service), (svcByName(t.service) || {}).name]);
    // the student's own other package sessions also block their times
    pickers.forEach((o, j) => { if (j !== idx && o.time && o.date.value === d) busy.push([toMin(o.time), toMin(o.time) + len, null, true]); });
    let open = 0, stillOk = false;
    wins.forEach(([a, b]) => {
      for (let s = a; s + len <= b; s += step) {
        // several students may join the same batch: same-topic, same-time batch requests don't clash
        const hit = busy.find(([x, y, name]) => s < y && x < s + len && !(isBatch && name === myName && x === s));
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'slot'; btn.dataset.t = hhmm(s);
        btn.setAttribute('role', 'radio');
        btn.innerHTML = `${fmt12(s)} <span class="end">– ${fmt12(s + len)}</span>`;
        if (hit) { btn.disabled = true; btn.title = hit[3] ? 'You picked this time for another session' : 'Already requested'; }
        else open++;
        const on = !hit && p.time === hhmm(s);
        if (on) stillOk = true;
        btn.classList.toggle('on', on); btn.setAttribute('aria-checked', String(on));
        box.appendChild(btn);
      }
    });
    if (!stillOk) p.time = '';
    const label = isBatch ? 'Sunday night batch: 5 PM – 8 PM' : (weekend ? 'Weekend: 9 AM–1 PM & 5 PM–8 PM' : 'Weekday: 5 PM–8 PM');
    hint.textContent = `${longDate(d)} · ${label}${open ? '' : ' · No open times left, please try another date.'}`;
  }
  function renderSlots() { pickers.forEach(renderPicker); updateSummary(); }

  function nextSunday() {
    const n = parseYmd(MIN_D);
    while (!C.BATCH.days.includes(n.getUTCDay())) n.setUTCDate(n.getUTCDate() + 1);
    return ymd(n);
  }
  function onServiceChange() {
    syncPickers();
    const svc = service(), d0 = pickers[0].date;
    if (svc && C.SERVICES[svc].batch && (!d0.value || !C.BATCH.days.includes(parseYmd(d0.value).getUTCDay()))) { d0.value = nextSunday(); pickers[0].time = ''; }
    $('#topicPick').classList.remove('invalid'); $('#formatPick').classList.remove('invalid');
    renderSlots();
  }
  $$('input[name=topic], input[name=format]').forEach(r => r.addEventListener('change', onServiceChange));
  $$('[data-pick]').forEach(a => a.addEventListener('click', () => {
    const S = C.SERVICES[a.dataset.pick];
    $(`input[name=topic][value=${S.topic}]`).checked = true;
    if (S.topic !== 'combo') $(`input[name=format][value=${S.batch ? 'batch' : 'individual'}]`).checked = true;
    onServiceChange();
  }));

  const chosen = () => pickers.map(p => ({ date: p.date.value, time: p.time }));
  function updateSummary() {
    const svc = service(), s = $('#summary'), c = chosen();
    const tot = $('#payTotal');
    if (tot) tot.innerHTML = svc ? `${C.SERVICES[svc].fee} BDT${C.SERVICES[svc].oldFee ? ` <s>${C.SERVICES[svc].oldFee}</s>` : ''}` : 'Choose a service';
    if (!svc || c.some(x => !x.date || !x.time)) { s.style.display = 'none'; return; }
    const S = C.SERVICES[svc];
    const when = x => `<b>${longDate(x.date)}</b> at <b>${fmt12(toMin(x.time))} BST</b>`;
    s.innerHTML = svc === 'combo'
      ? `You're requesting the <b>${S.name}</b>:<br>${c.map((x, i) => `Session ${i + 1} · ${COMBO_SESSIONS[i]}: ${when(x)}`).join('<br>')}<br>Fee <b>${S.fee} BDT</b> <s>${S.oldFee}</s> for all 3 sessions`
      : `You're requesting <b>${S.name}</b> (${S.duration}) on ${when(c[0])} · Fee <b>${S.fee} BDT</b>${S.oldFee ? ` <s>${S.oldFee}</s>` : ''}`;
    s.style.display = 'block';
  }

  /* ---------- live "now in BST" note ---------- */
  function tick() { const n = bstNow(); $('#nowBst').textContent = `Current time in Bangladesh: ${fmt12(n.getUTCHours() * 60 + n.getUTCMinutes())}, ${n.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })}`; }
  tick(); setInterval(tick, 30000);

  /* ---------- load already-requested slots ---------- */
  async function loadTaken() {
    if (!C.BOOKING_ENDPOINT || C.BOOKING_ENDPOINT === 'demo') return;
    try {
      const r = await fetch(C.BOOKING_ENDPOINT, { method: 'GET' });
      const j = await r.json(); if (j.ok) { taken = j.taken || []; renderSlots(); }
    } catch (e) { /* availability is best-effort; server re-checks clashes */ }
  }

  /* ---------- submit ---------- */
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#formErr'); err.textContent = '';
    $$('.invalid', form).forEach(x => x.classList.remove('invalid'));
    let first = null;
    const mark = (el, msg) => { el.classList.add('invalid'); if (!first) { first = el; err.textContent = msg; } };

    if (!$('input[name=topic]:checked')) mark($('#topicPick'), 'Please choose a service: CV, SOP or the package.');
    else if (!service()) mark($('#formatPick'), 'Please choose Batch or Individual.');
    const label = i => pickers.length > 1 ? ` for session ${i + 1} (${COMBO_SESSIONS[i]})` : '';
    pickers.forEach((pk, i) => {
      if (!pk.date.value) mark(pk.date, 'Please choose an appointment date' + label(i) + '.');
      else if (!pk.time) mark(pk.slots, 'Please choose an appointment time' + label(i) + '.');
    });
    if (!first && pickers.length > 1) {
      const c = chosen().map(x => x.date + ' ' + x.time);
      if (c.some((x, i) => i && x <= c[i - 1])) mark(pickers[1].slots, 'Please choose the sessions in order: CV first, then SOP, then Professor email.');
    }
    $$('input[required]:not([type=radio]):not([type=checkbox]):not([type=hidden]), select[required]', form).forEach(el => {
      if (!el.value.trim() || !el.checkValidity()) mark(el, `Please check: ${el.closest('label').firstChild.textContent.trim()}`);
    });
    if (!$('input[name=academicStatus]:checked')) mark($('.chips'), 'Please choose your academic status.');
    if (!form.agree.checked) mark($('.agree'), 'Please tick the confirmation box.');
    if (first) { first.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }

    const fd = new FormData(form);
    const extras = fd.getAll('extras');
    const addMore = [extras.join(', '), (fd.get('addMoreText') || '').trim()].filter(Boolean).join(' | ');
    const payload = {
      name: fd.get('name').trim(), email: fd.get('email').trim(), whatsapp: fd.get('whatsapp').trim(),
      address: fd.get('address').trim(), university: fd.get('university').trim(), department: fd.get('department').trim(),
      academicStatus: fd.get('academicStatus'), studyYear: fd.get('studyYear'), occupation: fd.get('occupation'),
      service: service(), addMore, date: pickers[0].date.value, time: pickers[0].time,
      sessions: service() === 'combo' ? chosen() : undefined,
      website: fd.get('website') || ''
    };

    const btn = $('#submitBtn'); btn.disabled = true; btn.textContent = 'Sending…';
    try {
      let res;
      if (C.BOOKING_ENDPOINT === 'demo') res = { ok: true, bookingId: 1000 };
      else if (!C.BOOKING_ENDPOINT) throw new Error('The booking system is not connected yet. Please contact us on WhatsApp.');
      else {
        const r = await fetch(C.BOOKING_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
        res = await r.json();
      }
      if (!res.ok && res.error === 'Unknown service.') throw new Error('Booking for this service opens very soon. Please message us on WhatsApp to book it now.');
      if (!res.ok) throw new Error(res.error || 'Something went wrong. Please try again.');
      showSuccess(res.bookingId, payload);
      loadTaken();
    } catch (ex) {
      err.textContent = ex.message || 'Network error. Please try again.';
    } finally {
      btn.disabled = false; btn.textContent = 'Make Payment';
    }
  });

  function showSuccess(id, p) {
    const S = C.SERVICES[p.service];
    lastBooking = id;
    form.hidden = true; $('#success').hidden = false;
    $('#bid').textContent = '#' + id;
    $('#successText').innerHTML = (p.sessions
      ? `${esc(S.name)}:<br>${p.sessions.map((x, i) => `Session ${i + 1} · ${COMBO_SESSIONS[i]}: ${esc(longDate(x.date))} at ${fmt12(toMin(x.time))} BST`).join('<br>')}<br>`
      : `${esc(S.name)} · ${esc(longDate(p.date))} at ${fmt12(toMin(p.time))} BST. `) + `A copy was sent to <b>${esc(p.email)}</b>.`;
    $('#payAmount').textContent = S.fee + ' BDT';
    openVerify(id, p.email, true);
    $('#success').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- payment receipt upload ---------- */
  const vf = $('#verify');
  const MAX_BYTES = 8 * 1024 * 1024;
  function openVerify(id, email, fromBooking) {
    vf.hidden = false;
    $$('#verify > :not(#verifyDone)').forEach(el => { if (el.id !== 'verifyErr') el.hidden = false; });
    $('#verifyDone').hidden = true; $('#verifyErr').textContent = '';
    if (id) vf.bookingId.value = id;
    if (email) vf.email.value = email;
    $('#verifyIds').hidden = !!fromBooking;          // after booking we already know ID + email
    vf.receipt.value = ''; $('#receiptPreview').hidden = true;
    $('#dropText').innerHTML = '<b>Choose a screenshot or receipt</b><small>JPG, PNG or PDF · up to 8 MB</small>';
  }
  $('#openVerify').addEventListener('click', e => {
    e.preventDefault(); openVerify(null, null, false); vf.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  if (location.hash === '#verify') openVerify(null, null, false);

  vf.receipt.addEventListener('change', () => {
    const f = vf.receipt.files[0], pv = $('#receiptPreview');
    $('#drop').classList.remove('invalid');
    if (!f) return;
    $('#dropText').innerHTML = `<b>${esc(f.name)}</b><small>${(f.size / 1048576).toFixed(1)} MB · tap to change</small>`;
    if (f.type.startsWith('image/')) { pv.src = URL.createObjectURL(f); pv.hidden = false; } else pv.hidden = true;
  });

  // shrink big photos/screenshots so uploads are fast on mobile data
  function shrinkImage(file) {
    return new Promise((resolve) => {
      if (!file.type.startsWith('image/') || file.type === 'image/gif') return resolve(file);
      const img = new Image();
      img.onload = () => {
        const max = 1800, k = Math.min(1, max / Math.max(img.width, img.height));
        if (k === 1 && file.size < 1.5 * 1048576) return resolve(file);
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(b => resolve(b ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file), 'image/jpeg', 0.85);
      };
      img.onerror = () => resolve(file);
      img.src = URL.createObjectURL(file);
    });
  }
  const toBase64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f); });

  vf.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#verifyErr'); err.textContent = '';
    const id = String(vf.bookingId.value).replace(/\D/g, ''), email = vf.email.value.trim(), file = vf.receipt.files[0];
    if (!id) { vf.bookingId.classList.add('invalid'); err.textContent = 'Please enter your Booking ID.'; return; }
    if (!vf.email.checkValidity() || !email) { vf.email.classList.add('invalid'); err.textContent = 'Please enter the email you used for booking.'; return; }
    if (!file) { $('#drop').classList.add('invalid'); err.textContent = 'Please choose a screenshot or receipt of your transfer.'; return; }
    if (!/^image\/|application\/pdf/.test(file.type)) { err.textContent = 'Please upload an image (JPG/PNG) or a PDF.'; return; }

    const btn = $('#verifyBtn'); btn.disabled = true; btn.textContent = 'Uploading…';
    try {
      const f = await shrinkImage(file);
      if (f.size > MAX_BYTES) throw new Error('The file is larger than 8 MB. Please upload a smaller screenshot.');
      const payload = { action: 'receipt', bookingId: id, email, fileName: f.name, mimeType: f.type || 'application/octet-stream', data: await toBase64(f) };
      let res;
      if (C.BOOKING_ENDPOINT === 'demo') res = { ok: true };
      else {
        const r = await fetch(C.BOOKING_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
        res = await r.json();
      }
      // an older backend version doesn't know receipt uploads yet
      if (!res.ok && /^Missing field: name$/.test(res.error || '')) throw new Error('Receipt upload isn\'t switched on yet. Please send your payment screenshot to us on WhatsApp with your Booking ID.');
      if (!res.ok) throw new Error(res.error || 'Upload failed. Please try again.');
      $$('#verify > :not(#verifyDone)').forEach(el => el.hidden = true);
      $('#verifyId').textContent = '#' + id;
      $('#verifyDone').hidden = false;
    } catch (ex) {
      err.textContent = ex.message || 'Network error. Please try again.';
    } finally {
      btn.disabled = false; btn.textContent = 'Request Payment Verification';
    }
  });

  $('#againBtn').addEventListener('click', () => {
    form.reset(); pickers = []; syncPickers(); renderSlots(); form.hidden = false; $('#success').hidden = true; vf.hidden = true;
    form.scrollIntoView({ behavior: 'smooth' });
  });

  renderBank(); syncPickers(); renderSlots(); loadTaken();
})();
