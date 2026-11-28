(() => {
  const $ = id => document.getElementById(id);
  const SHARE_BASE = 'https://claude.ai/artifact/TzUq93bEJMt6fChofrJweC';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const setup = $('setup'), pick = $('pick'), sent = $('sent'), letter = $('letter');
  const file = $('file'), pill = $('pill'), pillText = $('pillText'), thumb = $('thumb'), change = $('change'), note = $('note');
  const pickText = $('pickText'), send = $('send'), sendText = $('sendText'), back = $('back'), pickError = $('pickError');
  const link = $('link'), copy = $('copy'), copyText = $('copyText'), openIt = $('openIt');

  let imgURL = null;      // local preview URL of the photo
  let imgFile = null;     // the picked file
  let chosen = -1;        // index of the chosen word
  let caps = null;        // { db, assets } once the viewer answers; null when running outside Claude

  const show = el => { for (const s of [setup, pick, sent, letter]) s.hidden = s !== el; scrollTo({ top: 0 }); };

  /* ---------- Capabilities (only exist inside the Claude viewer) ---------- */
  async function loadCaps() {
    try {
      if (!window.claude || !claude.use) return;
      const [db, assets] = await Promise.all([claude.use('db'), claude.use('assets')]);
      caps = { db, assets };
    } catch (e) { caps = null; }
  }
  const capsReady = loadCaps();

  /* ---------- 1. Upload + write ---------- */
  function takeFile(f) {
    if (!f || !f.type.startsWith('image/')) return;
    if (imgURL) URL.revokeObjectURL(imgURL);
    imgFile = f; imgURL = URL.createObjectURL(f);
    thumb.src = imgURL; thumb.hidden = false; change.hidden = false;
    pillText.textContent = 'choose a word';
  }
  file.addEventListener('change', () => takeFile(file.files[0]));
  change.addEventListener('click', () => file.click());
  ['dragover', 'drop'].forEach(t => setup.addEventListener(t, e => e.preventDefault()));
  setup.addEventListener('drop', e => takeFile(e.dataTransfer.files[0]));

  pill.addEventListener('click', () => {
    if (!imgURL) { file.click(); return; }
    if (!note.value.trim()) {
      const box = note.parentElement;
      box.classList.remove('nudge'); void box.offsetWidth; box.classList.add('nudge');
      note.focus(); return;
    }
    startPicking(note.value.trim());
  });

  /* ---------- Shared text rendering ---------- */
  // Every word is a span of letter spans. Returns the word elements in order (global word index).
  function renderText(container, text) {
    container.textContent = '';
    const words = [];
    text.split(/\n+/).map(s => s.trim()).filter(Boolean).forEach(line => {
      const p = document.createElement('p');
      line.split(/(\s+)/).forEach(t => {
        if (!t) return;
        if (/^\s+$/.test(t)) { p.append(' '); return; }
        const w = document.createElement('span');
        w.className = 'w';
        [...t].forEach(ch => { const c = document.createElement('span'); c.className = 'c'; c.textContent = ch; w.append(c); });
        p.append(w); words.push(w);
      });
      container.append(p);
    });
    return words;
  }
  const makeUnderline = () => {
    const ul = document.createElement('img');
    ul.className = 'ul'; ul.src = 'assets/underline.svg'; ul.alt = ''; ul.draggable = false;
    return ul;
  };

  /* ---------- 2. Pick the word ---------- */
  function startPicking(text) {
    chosen = -1; pickError.hidden = true;
    const words = renderText(pickText, text);
    words.forEach((w, i) => {
      w.tabIndex = 0; w.setAttribute('role', 'button');
      const choose = () => {
        words.forEach(o => { o.classList.remove('chosen'); o.querySelector(':scope > .ul')?.remove(); });
        w.classList.add('chosen'); w.append(makeUnderline());
        chosen = i; send.disabled = false; sendText.textContent = caps?.db && caps?.assets ? 'send to my friend' : 'preview my letter';
      };
      w.addEventListener('click', choose);
      w.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } });
    });
    send.disabled = true; sendText.textContent = 'choose a word';
    show(pick);
  }
  back.addEventListener('click', () => show(setup));

  /* ---------- 3. Send ---------- */
  async function shrink(f) {
    // Keep uploads light: max 1600px, JPEG.
    const src = URL.createObjectURL(f);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      return await new Promise(res => cv.toBlob(b => res(b || f), 'image/jpeg', 0.86));
    } catch (e) { return f; } finally { URL.revokeObjectURL(src); }
  }
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

  send.addEventListener('click', async () => {
    if (chosen < 0) return;
    await capsReady;
    if (!(caps?.db && caps?.assets)) { // running outside Claude (or not an editor): just preview
      renderLetter(note.value.trim(), chosen, imgURL); show(letter); return;
    }
    send.disabled = true; sendText.textContent = 'sending…'; pickError.hidden = true;
    try {
      const blob = await shrink(imgFile);
      const asset = await caps.assets.upload(blob);
      const id = newId();
      await caps.db.collection('letters').doc(id).set({
        note: note.value.trim(), wordIndex: chosen, imageId: asset.id, created: new Date().toISOString()
      });
      link.value = SHARE_BASE + '#to-' + id;
      copyText.textContent = 'copy link';
      show(sent);
    } catch (e) {
      pickError.textContent = 'Could not send the letter (' + (e && (e.code || e.message) || 'unknown error') + '). Try again.';
      pickError.hidden = false; send.disabled = false; sendText.textContent = 'send to my friend';
    }
  });

  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link.value); copyText.textContent = 'copied'; }
    catch (e) { link.focus(); link.select(); copyText.textContent = 'press copy on your keyboard'; }
  });
  link.addEventListener('focus', () => link.select());
  openIt.addEventListener('click', () => { location.hash = link.value.split('#')[1]; });

  /* ---------- 4. The letter (what the friend sees) ---------- */
  function renderLetter(text, wordIndex, src) {
    letter.classList.remove('open');
    const words = renderText(letter, text);
    const key = words[wordIndex];
    if (!key) return;
    key.classList.add('key');
    key.tabIndex = 0; key.setAttribute('role', 'button'); key.setAttribute('aria-expanded', 'false');
    key.setAttribute('aria-label', key.textContent + ' — open the photo');
    key.append(makeUnderline());
    const fig = document.createElement('figure');
    fig.className = 'photo';
    const im = document.createElement('img'); im.src = src; im.alt = 'The memory';
    fig.append(im);
    key.after(fig); // hidden until opened; display:block splits the paragraph around it
    key.addEventListener('click', () => toggle(key, fig));
    key.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(key, fig); } });
  }

  async function openShared(id) {
    show(letter);
    letter.textContent = 'opening your letter…';
    await capsReady;
    if (!caps?.db) { letter.textContent = 'Sign in to Claude to open this letter.'; return; }
    try {
      const snap = await caps.db.collection('letters').doc(id).get();
      const d = snap.exists && snap.data();
      if (!d) { letter.textContent = 'This letter could not be found.'; return; }
      renderLetter(String(d.note), Number(d.wordIndex), '/_blob/' + encodeURIComponent(String(d.imageId)));
    } catch (e) { letter.textContent = 'This letter could not be opened.'; }
  }

  function route() {
    const m = /^#to-([a-z0-9]+)$/.exec(location.hash);
    if (m) openShared(m[1]);
  }
  addEventListener('hashchange', route);
  route();

  /* ---------- Kinetic open / close (FLIP per letter) ---------- */
  let busy = false;
  const rand = (a, b) => a + Math.random() * (b - a);
  const center = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const canvasScale = () => $('canvas').getBoundingClientRect().width / 623 || 1;

  function toggle(key, fig) {
    if (busy) return;
    const opening = !letter.classList.contains('open');
    if (reduce) { letter.classList.toggle('open', opening); key.setAttribute('aria-expanded', opening); return; }
    busy = true;

    const chars = [...letter.querySelectorAll('.c')];
    const before = chars.map(c => c.getBoundingClientRect());
    const kb = key.getBoundingClientRect();

    letter.classList.toggle('open', opening);
    key.setAttribute('aria-expanded', opening);
    const after = chars.map(c => c.getBoundingClientRect());
    const k = center(kb);
    const scale = canvasScale();
    let longest = 0;

    chars.forEach((c, i) => {
      const a = after[i], b = before[i];
      const dx = (b.left - a.left) / scale, dy = (b.top - a.top) / scale;
      const dist = Math.hypot(a.left - k.x, a.top - k.y) / scale;
      const delay = Math.min(dist * 1.1, 900);
      const dur = 900 + rand(0, 500);
      const spin = rand(-200, 200);
      const moved = Math.hypot(dx, dy) > 1;
      const lift = rand(40, 140) * (Math.random() < .5 ? -1 : 1);
      const kf = [
        { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(1)`, offset: 0 },
        { transform: `translate(${dx * .35}px, ${dy * .35 + lift}px) rotate(${spin}deg) scale(${rand(1.5, 2.6)})`, offset: .35 },
        { transform: `translate(${-dx * .05}px, ${-dy * .05}px) rotate(${-spin * .2}deg) scale(.85)`, offset: .75 },
        { transform: 'translate(0,0) rotate(0deg) scale(1)', offset: 1 }
      ];
      if (!moved) { kf[0].transform = 'translate(0,0) rotate(0deg) scale(1)'; kf[1].transform = `translate(0, ${lift * .4}px) rotate(${spin}deg) scale(1.8)`; }
      c.animate(kf, { duration: dur, delay, easing: 'cubic-bezier(.3,1.4,.5,1)', fill: 'backwards' });
      longest = Math.max(longest, delay + dur);
    });

    key.animate([
      { transform: 'scale(1) rotate(0)' }, { transform: 'scale(1.8) rotate(-8deg)', offset: .3 },
      { transform: 'scale(.9) rotate(4deg)', offset: .6 }, { transform: 'scale(1) rotate(0)' }
    ], { duration: 700, easing: 'ease-out' });

    burst(kb, key.textContent);

    if (opening) {
      const fr = fig.getBoundingClientRect();
      const ox = ((k.x - fr.left) / fr.width) * 100, oy = ((k.y - fr.top) / fr.height) * 100;
      fig.animate([
        { clipPath: `circle(0% at ${ox}% ${oy}%)`, transform: 'scale(.3) rotate(-14deg)', filter: 'blur(14px) saturate(3) contrast(1.4)' },
        { clipPath: `circle(60% at ${ox}% ${oy}%)`, transform: 'scale(1.08) rotate(3deg)', filter: 'blur(2px) saturate(1.6)', offset: .6 },
        { clipPath: `circle(150% at ${ox}% ${oy}%)`, transform: 'scale(1) rotate(0)', filter: 'none' }
      ], { duration: 1200, delay: 150, easing: 'cubic-bezier(.2,1.2,.4,1)', fill: 'backwards' });
      fig.querySelector('img').animate(
        [{ transform: 'scale(1.8) rotate(8deg)' }, { transform: 'scale(1) rotate(0)' }],
        { duration: 1600, delay: 150, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' });
    }

    setTimeout(() => { busy = false; }, Math.min(longest, 1800));
    if (opening) setTimeout(() => fig.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
  }

  function burst(rect, word) {
    [...word.replace(/[^\p{L}]/gu, '')].forEach((ch, i, arr) => {
      const s = document.createElement('span');
      s.className = 'burst'; s.textContent = ch;
      s.style.cssText = `left:${rect.left + scrollX + (rect.width / arr.length) * i}px; top:${rect.top + scrollY}px; font-size:${rand(22, 44)}px;`;
      document.body.append(s);
      const ang = rand(0, Math.PI * 2), d = rand(80, 260);
      s.animate([
        { transform: 'translate(0,0) rotate(0) scale(1)', opacity: 1 },
        { transform: `translate(${Math.cos(ang) * d}px, ${Math.sin(ang) * d - 60}px) rotate(${rand(-540, 540)}deg) scale(${rand(.6, 2)})`, opacity: 0 }
      ], { duration: rand(900, 1500), easing: 'cubic-bezier(.1,.8,.3,1)' }).onfinish = () => s.remove();
    });
  }
})();
