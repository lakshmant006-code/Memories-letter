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

  /* ---------- Smooth open / close (FLIP per letter) ---------- */
  let busy = false;
  const EASE = 'cubic-bezier(.65, 0, .35, 1)';           // ease-in-out
  const DUR = 1300;
  const center = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const canvasScale = () => $('canvas').getBoundingClientRect().width / 623 || 1;

  function toggle(key, fig) {
    if (busy) return;
    const opening = !letter.classList.contains('open');
    if (reduce) { letter.classList.toggle('open', opening); key.setAttribute('aria-expanded', opening); return; }
    busy = true;

    const chars = [...letter.querySelectorAll('.c')];
    const before = chars.map(c => c.getBoundingClientRect());
    const figBefore = fig.getBoundingClientRect();
    const kb = key.getBoundingClientRect();
    const k = center(kb);

    letter.classList.toggle('open', opening);
    // The underline belongs to the word, so it glides with it instead of jumping.
    const ul = key.querySelector(':scope > .ul');
    const ka = key.getBoundingClientRect(), s0 = canvasScale();
    if (ul) ul.animate([{ transform: `translate(${(kb.left - ka.left) / s0}px, ${(kb.top - ka.top) / s0}px)` }, { transform: 'translate(0,0)' }],
      { duration: DUR, easing: EASE });
    key.setAttribute('aria-expanded', opening);
    const after = chars.map(c => c.getBoundingClientRect());
    const scale = canvasScale();
    let longest = 0;

    // Text: each letter glides from where it was to where it lands. A small stagger that
    // starts at the tapped word and spreads outward keeps it flowing, not jumpy.
    chars.forEach((c, i) => {
      const a = after[i], b = before[i];
      const dx = (b.left - a.left) / scale, dy = (b.top - a.top) / scale;
      if (Math.abs(dx) < .5 && Math.abs(dy) < .5) return;
      const dist = Math.hypot(a.left - k.x, a.top - k.y) / scale;
      const delay = Math.min(dist * 0.35, 260);
      c.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
        { duration: DUR, delay, easing: EASE, fill: 'backwards' });
      longest = Math.max(longest, delay + DUR);
    });

    if (opening) {
      // Photo: eases down out of the line of text, then settles.
      fig.animate([
        { clipPath: 'inset(0 0 100% 0 round 20px)', opacity: 0, transform: 'translateY(-28px)' },
        { clipPath: 'inset(0 0 0 0 round 20px)', opacity: 1, transform: 'translateY(0)' }
      ], { duration: 1500, delay: 250, easing: EASE, fill: 'backwards' });
      longest = Math.max(longest, 1750);
      setTimeout(() => fig.scrollIntoView({ behavior: 'smooth', block: 'center' }), 500);
    } else {
      // Photo: a ghost of it lifts back up into the text while the lines close the gap.
      const ghost = fig.cloneNode(true);
      ghost.classList.add('ghost');
      Object.assign(ghost.style, {
        display: 'block', position: 'fixed', margin: 0, left: figBefore.left + 'px', top: figBefore.top + 'px',
        width: figBefore.width + 'px', height: figBefore.height + 'px', zIndex: 4, pointerEvents: 'none'
      });
      const gi = ghost.querySelector('img'); gi.style.cssText = 'display:block;width:100%;height:100%;object-fit:cover;';
      document.body.append(ghost);
      ghost.animate([
        { clipPath: 'inset(0 0 0 0 round 20px)', opacity: 1, transform: 'translateY(0)' },
        { clipPath: 'inset(0 0 100% 0 round 20px)', opacity: 0, transform: 'translateY(-28px)' }
      ], { duration: 1100, easing: EASE, fill: 'forwards' }).onfinish = () => ghost.remove();
      longest = Math.max(longest, 1100);
    }

    setTimeout(() => { busy = false; }, longest);
  }
})();
