(() => {
  const $ = id => document.getElementById(id);
  const SHARE_BASE = 'https://claude.ai/artifact/TzUq93bEJMt6fChofrJweC';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const setup = $('setup'), pick = $('pick'), sent = $('sent'), letter = $('letter');
  const file = $('file'), pill = $('pill'), pillText = $('pillText'), thumb = $('thumb'), change = $('change'), note = $('note');
  const pickText = $('pickText'), send = $('send'), sendText = $('sendText'), back = $('back'), pickError = $('pickError');
  const link = $('link'), copy = $('copy'), copyText = $('copyText'), openIt = $('openIt');
  const previewBox = $('previewBox'), previewImg = $('previewImg'), modes = $('modes'), modeHint = $('modeHint'),
        save = $('save'), save2 = $('save2'), sentImg = $('sentImg');

  let imgURL = null;      // local preview URL of the photo
  let imgFile = null;     // the picked file
  let chosen = -1;        // index of the chosen word
  let mode = 'photo';     // 'photo' | 'ascii'
  let out = null;         // { url, blob } the picture your friend will get
  let downloads = null;
  let caps = null;        // { db, assets } once the viewer answers; null when running outside Claude

  const show = el => { for (const s of [setup, pick, sent, letter]) s.hidden = s !== el; scrollTo({ top: 0 }); };

  /* ---------- Capabilities (only exist inside the Claude viewer) ---------- */
  async function loadCaps() {
    try {
      if (!window.claude || !claude.use) return;
      const [db, assets] = await Promise.all([claude.use('db'), claude.use('assets')]);
      caps = { db, assets };
      downloads = await claude.use('downloads');
      if (downloads) { save.hidden = !out; }
    } catch (e) { caps = null; }
  }
  const capsReady = loadCaps();

  /* ---------- 1. Upload + write ---------- */
  function takeFile(f) {
    if (!f || !f.type.startsWith('image/')) return;
    if (imgURL) URL.revokeObjectURL(imgURL);
    imgFile = f; imgURL = URL.createObjectURL(f);
    change.hidden = false; modes.hidden = false; previewBox.hidden = false;
    pillText.textContent = 'choose a word';
    refresh();
  }
  file.addEventListener('change', () => takeFile(file.files[0]));
  change.addEventListener('click', () => file.click());
  ['dragover', 'drop'].forEach(t => setup.addEventListener(t, e => e.preventDefault()));
  setup.addEventListener('drop', e => takeFile(e.dataTransfer.files[0]));

  /* ---------- Picture style ---------- */
  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

  // Draws the photo out of the memory's own letters, small and dense, each one in the colour of the pixel it sits on.
  async function asciiBlob(text) {
    const img = await loadImg(imgURL);
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) / 2;
    const W = 1800, cols = 210, cw = W / cols, chh = cw * 1.55, rows = Math.round(W / chh);
    // Step down in two stages so the colours are averaged, not skipped over.
    const mid = document.createElement('canvas'); mid.width = cols * 3; mid.height = rows * 3;
    const mctx = mid.getContext('2d'); mctx.imageSmoothingQuality = 'high';
    mctx.drawImage(img, sx, sy, side, side, 0, 0, mid.width, mid.height);
    const s = document.createElement('canvas'); s.width = cols; s.height = rows;
    const sctx = s.getContext('2d', { willReadFrequently: true }); sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(mid, 0, 0, cols, rows);
    const px = sctx.getImageData(0, 0, cols, rows).data;
    const letters = [...text.replace(/\s+/g, '')];
    const chars = letters.length ? letters : [...'memory'];
    const cv = document.createElement('canvas'); cv.width = W; cv.height = Math.round(rows * chh);
    const o = cv.getContext('2d');
    o.fillStyle = '#0b0b0c'; o.fillRect(0, 0, cv.width, cv.height);
    o.textAlign = 'center'; o.textBaseline = 'middle';
    o.font = `600 ${Math.round(chh * 0.98)}px Inter, system-ui, sans-serif`;
    let n = 0;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4;
      let r = px[i], g = px[i + 1], bl = px[i + 2];
      if (Math.max(r, g, bl) < 14) { n++; continue; }           // true black stays empty
      const lift = v => Math.min(255, 255 * Math.pow(v / 255, .78) * 1.08) | 0;   // lift shadows a little so detail shows
      o.fillStyle = `rgb(${lift(r)},${lift(g)},${lift(bl)})`;
      o.fillText(chars[n++ % chars.length], x * cw + cw / 2, y * chh + chh / 2);
    }
    return await new Promise(res => cv.toBlob(res, 'image/png'));
  }

  let renderToken = 0, art = null;   // art = the ASCII version { url, blob }
  async function refresh() {
    if (!imgFile) return;
    const token = ++renderToken;
    let next = null;
    if (mode !== 'photo') {
      const blob = await asciiBlob(note.value);
      next = { url: URL.createObjectURL(blob), blob };
    }
    if (token !== renderToken) { if (next) URL.revokeObjectURL(next.url); return; }
    if (art) URL.revokeObjectURL(art.url);
    art = next;
    out = art ? { url: art.url, blob: art.blob, ascii: true } : { url: imgURL, blob: null, ascii: false };
    previewImg.src = out.url; thumb.src = out.url; thumb.hidden = false;
    previewBox.classList.toggle('ascii', !!art);
    modeHint.textContent = mode === 'ascii' ? 'Your memory\u2019s own letters draw the picture, each in the colour it sits on.'
      : mode === 'both' ? 'Your friend gets the photo and can switch it to the letter version. Shown here: the letter version.' : '';
    modeHint.hidden = mode === 'photo';
    if (downloads) save.hidden = false;
  }
  modes.addEventListener('click', e => {
    const b = e.target.closest('.mode'); if (!b) return;
    mode = b.dataset.mode;
    modes.querySelectorAll('.mode').forEach(m => m.classList.toggle('on', m === b));
    refresh();
  });
  let typing; note.addEventListener('input', () => { if (mode === 'ascii') { clearTimeout(typing); typing = setTimeout(refresh, 500); } });

  async function pictureBlob() { return out?.blob || await shrink(imgFile); }
  async function savePicture() {
    if (!downloads || !imgFile) return;
    try {
      const blob = await pictureBlob();
      await downloads.save({ filename: out?.ascii ? 'my-memory.png' : 'my-memory.jpg', data: blob });
    } catch (e) { /* declined or unavailable: nothing to do */ }
  }
  save.addEventListener('click', savePicture);
  save2.addEventListener('click', savePicture);

  pill.addEventListener('click', () => {
    if (!imgURL) { file.click(); return; }
    if (!note.value.trim()) {
      const box = note.parentElement;
      box.classList.remove('nudge'); void box.offsetWidth; box.classList.add('nudge');
      note.focus(); return;
    }
    refresh().then(() => startPicking(note.value.trim()));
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
      renderLetter(note.value.trim(), chosen, { photo: imgURL, ascii: art?.url }, mode); show(letter); return;
    }
    send.disabled = true; sendText.textContent = 'sending…'; pickError.hidden = true;
    try {
      const doc = { note: note.value.trim(), wordIndex: chosen, mode, created: new Date().toISOString() };
      if (mode === 'ascii') doc.imageId = (await caps.assets.upload(art.blob)).id;
      else {
        doc.imageId = (await caps.assets.upload(await shrink(imgFile))).id;
        if (mode === 'both') doc.asciiId = (await caps.assets.upload(art.blob)).id;
      }
      const id = newId();
      await caps.db.collection('letters').doc(id).set(doc);
      link.value = SHARE_BASE + '#to-' + id;
      copyText.textContent = 'copy link';
      sentImg.src = out.url; save2.hidden = !downloads;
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
  function renderLetter(text, wordIndex, src, kind) { // src = { photo, ascii }
    letter.classList.remove('open');
    const words = renderText(letter, text);
    const key = words[wordIndex];
    if (!key) return;
    key.classList.add('key');
    key.tabIndex = 0; key.setAttribute('role', 'button'); key.setAttribute('aria-expanded', 'false');
    key.setAttribute('aria-label', key.textContent + ' — open the photo');
    key.append(makeUnderline());
    const fig = document.createElement('figure');
    fig.className = 'photo' + (kind === 'ascii' ? ' ascii' : '') + (kind === 'both' ? ' both' : '');
    const im = document.createElement('img'); im.alt = 'The memory'; im.src = kind === 'ascii' ? src.ascii : src.photo;
    fig.append(im);
    if (kind === 'both' && src.ascii) {
      const ai = document.createElement('img'); ai.className = 'a-img'; ai.alt = 'The memory, drawn in letters'; ai.src = src.ascii;
      const sw = document.createElement('button'); sw.type = 'button'; sw.className = 'swap'; sw.textContent = 'see it in letters';
      sw.addEventListener('click', () => {
        const on = fig.classList.toggle('show-ascii');
        sw.textContent = on ? 'see the photo' : 'see it in letters';
      });
      fig.append(ai, sw);
    }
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
      const blob = id => '/_blob/' + encodeURIComponent(String(id));
      const kind = d.mode === 'ascii' ? 'ascii' : d.mode === 'both' ? 'both' : 'photo';
      renderLetter(String(d.note), Number(d.wordIndex), { photo: blob(d.imageId), ascii: kind === 'ascii' ? blob(d.imageId) : d.asciiId ? blob(d.asciiId) : null }, kind);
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
    // Letters that have to move, in reading order: they drop into place one after another.
    const movers = chars.map((c, i) => i).filter(i => Math.hypot(before[i].left - after[i].left, before[i].top - after[i].top) / scale >= .5);
    const rank = new Map(movers.map((i, n) => [i, n]));
    const spread = Math.min(1400, movers.length * 14);
    chars.forEach((c, i) => {
      if (!rank.has(i)) return;
      const a = after[i], b = before[i];
      const dx = (b.left - a.left) / scale, dy = (b.top - a.top) / scale;
      const delay = (rank.get(i) / Math.max(1, movers.length - 1)) * spread;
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
      const vis = fig.classList.contains('show-ascii') ? fig.querySelector('.a-img') : fig.querySelector('img');
      const gi = vis.cloneNode(); gi.style.cssText = 'display:block;width:100%;height:100%;object-fit:cover;opacity:1;position:static;';
      ghost.replaceChildren(gi); ghost.style.background = getComputedStyle(fig).backgroundColor;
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
