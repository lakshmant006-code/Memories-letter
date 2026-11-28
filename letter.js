(() => {
  const $ = id => document.getElementById(id);
  const SHARE_BASE = 'https://claude.ai/artifact/TzUq93bEJMt6fChofrJweC';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const setup = $('setup'), pick = $('pick'), sent = $('sent'), letter = $('letter');
  const file = $('file'), pill = $('pill'), pillText = $('pillText'), thumb = $('thumb'), change = $('change'), note = $('note');
  const pickText = $('pickText'), send = $('send'), sendText = $('sendText'), back = $('back'), pickError = $('pickError');
  const link = $('link'), copy = $('copy'), copyText = $('copyText'), openIt = $('openIt');
  const modes = $('modes'), emptyBox = $('emptyBox'), previewBox = $('previewBox'), previewImg = $('previewImg'), modeHint = $('modeHint'),
        save = $('save'), save2 = $('save2'), sentImg = $('sentImg');

  let imgURL = null;      // local preview URL of the photo
  let imgFile = null;     // the picked file
  let chosen = -1;        // index of the chosen word
  let mode = 'ascii';     // 'ascii' (drawn in letters) or 'photo' (the normal picture)
  let out = null;         // { url, blob } the picture your friend will get
  let downloads = null;
  let caps = null;        // { db, assets } once the viewer answers; null when running outside Claude

  const show = el => {
    for (const s of [setup, pick, sent, letter]) s.hidden = s !== el;
    $('canvas').dataset.view = el.id === 'letter' ? 'letter' : el.id;
    dispatchEvent(new Event('resize'));
    scrollTo({ top: 0 });
  };
  $('canvas').dataset.view = 'setup';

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
    change.hidden = false; previewBox.hidden = false; emptyBox.hidden = true; modes.hidden = false;
    pillText.textContent = 'choose a word';
    refresh();
  }
  file.addEventListener('change', () => takeFile(file.files[0]));
  change.addEventListener('click', () => file.click());
  emptyBox.addEventListener('click', () => file.click());
  ['dragover', 'drop'].forEach(t => setup.addEventListener(t, e => e.preventDefault()));
  setup.addEventListener('drop', e => takeFile(e.dataTransfer.files[0]));

  /* ---------- Picture style ---------- */
  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

  /* ---------- ASCII engine ----------
     Two renderings of the same photo and the same memory text:
       dense: 200 x 125 tiny letters, each in the colour of its spot and sized by brightness: a close ASCII picture.
       poem:  the memory set as readable lines (48 x 30), coloured the same way.
     The receiver sees the dense picture first and taps it to read the poem. */
  const W = 2000, FONT = 'Inter, system-ui, -apple-system, sans-serif', BG = '#0b0b0c';
  const mk = cols => { const cw = W / cols, ch = cw * 1.6; return { cols, cw, ch, rows: Math.round(W / ch) }; };
  const LAY = { dense: mk(200), poem: mk(48) };
  const COLS = LAY.dense.cols, ROWS = LAY.dense.rows, H = W;
  const liftSoft = v => Math.min(255, 255 * Math.pow(v / 255, .7) * 1.2) | 0;
  const liftPoem = v => Math.min(255, 70 + 185 * Math.pow(v / 255, .8)) | 0;     // keep shadows readable

  async function makeGrid(img) {
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) / 2;
    const mid = document.createElement('canvas'); mid.width = COLS * 2; mid.height = ROWS * 2;
    const m = mid.getContext('2d'); m.imageSmoothingQuality = 'high';
    m.drawImage(img, sx, sy, side, side, 0, 0, mid.width, mid.height);
    const small = document.createElement('canvas'); small.width = COLS; small.height = ROWS;
    const s = small.getContext('2d'); s.imageSmoothingQuality = 'high';
    s.drawImage(mid, 0, 0, COLS, ROWS);
    return small;
  }
  async function gridFromURL(url) {
    const img = await loadImg(url);
    const c = document.createElement('canvas'); c.width = COLS; c.height = ROWS;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, COLS, ROWS);
    return c;
  }
  // Word-wrap the memory into rows x cols characters, repeating it (with a dash between rounds) to fill the picture.
  function layoutText(text, cols, rows) {
    let words = text.trim().split(/\s+/).filter(Boolean);
    if (!words.length) words = ['memory'];
    const tokens = [...words, '\u2014'];
    const out = []; let ti = 0, rest = null;
    for (let r = 0; r < rows; r++) {
      let col = 0; const row = [];
      for (;;) {
        const w = rest ?? tokens[ti % tokens.length], fromRest = rest !== null;
        if (w.length > cols) { if (col === 0) { row.push(...w.slice(0, cols)); rest = w.slice(cols); col = cols; } break; }
        if (col + (col ? 1 : 0) + w.length > cols) break;
        if (col) { row.push(' '); col++; }
        row.push(...w); col += w.length;
        if (fromRest) rest = null; else ti++;
      }
      while (row.length < cols) row.push(' ');
      out.push(...row);
    }
    return out;
  }
  function cellsFrom(small, text, kind) {
    const L = LAY[kind];
    let src = small;
    if (small.width !== L.cols) {                       // resample the colour map to this layout
      src = document.createElement('canvas'); src.width = L.cols; src.height = L.rows;
      const x = src.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(small, 0, 0, L.cols, L.rows);
    }
    const px = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, L.cols, L.rows).data, cells = [];
    if (kind === 'poem') {
      const glyphs = layoutText(text, L.cols, L.rows);
      for (let y = 0; y < L.rows; y++) for (let x = 0; x < L.cols; x++) {
        const k = y * L.cols + x, i = k * 4, r = px[i], g = px[i + 1], b = px[i + 2], gl = glyphs[k], filler = gl === ' ', l = (.2126 * r + .7152 * g + .0722 * b) / 255;
        cells.push({ x: x * L.cw + L.cw / 2, y: y * L.ch + L.ch / 2, sz: Math.round(L.ch * .86 * (.82 + .18 * l)), a: filler ? .55 : 1,
          col: `rgb(${liftPoem(r)},${liftPoem(g)},${liftPoem(b)})`, ch: filler ? '\u00b7' : gl });
      }
    } else {
      const letters = [...text.replace(/\s+/g, '')], chars = letters.length ? letters : [...'memory']; let n = 0;
      for (let y = 0; y < L.rows; y++) for (let x = 0; x < L.cols; x++) {
        const i = (y * L.cols + x) * 4, r = px[i], g = px[i + 1], b = px[i + 2];
        if (Math.max(r, g, b) < 14) continue;               // true black stays empty
        const l = (.2126 * r + .7152 * g + .0722 * b) / 255;
        cells.push({ x: x * L.cw + L.cw / 2, y: y * L.ch + L.ch / 2, sz: Math.round(L.ch * (.72 + .5 * l)), a: 1,
          col: `rgb(${liftSoft(r)},${liftSoft(g)},${liftSoft(b)})`, ch: chars[n++ % chars.length] });
      }
    }
    return cells;
  }
  function prep(canvas) {
    const o = canvas.getContext('2d');
    o.globalAlpha = 1; o.fillStyle = BG; o.fillRect(0, 0, canvas.width, canvas.height);
    o.textAlign = 'center'; o.textBaseline = 'middle'; return o;
  }
  function renderFull(cells) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const o = prep(cv);
    for (const c of cells) { o.font = `400 ${c.sz}px ${FONT}`; o.globalAlpha = c.a; o.fillStyle = c.col; o.fillText(c.ch, c.x, c.y); }
    o.globalAlpha = 1; return cv;
  }
  const easeInOut = p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  // Wipes `full` onto the canvas, left to right, each row a little after the one above.
  // first: clear each row and let it rise into place. Otherwise it just wipes over what is there.
  function playWipe(cv, full, kind, first, alive) {
    const o = first ? prep(cv) : cv.getContext('2d'), L = LAY[kind];
    if (reduce) { o.globalAlpha = 1; o.drawImage(full, 0, 0); return; }
    const STEP = kind === 'dense' ? 11 : 45, DUR = kind === 'dense' ? 1000 : 900, END = (L.rows - 1) * STEP + DUR, t0 = performance.now(), EDGE = W * .1;
    (function step(now) {
      if (!alive()) return;
      const t = now - t0;
      for (let r = 0; r < L.rows; r++) {
        const p = (t - r * STEP) / DUR; if (p <= 0) break; if (p >= 1.02) continue;
        const e = easeInOut(Math.min(1, p)), y = r * L.ch, x1 = W * e, rise = first ? (1 - e) * L.ch * .35 : 0;
        o.save(); o.beginPath(); o.rect(0, y, W, L.ch); o.clip();
        if (first) { o.globalAlpha = 1; o.fillStyle = BG; o.fillRect(0, y, W, L.ch); }
        if (x1 > 0) o.drawImage(full, 0, y, x1, L.ch, 0, y + rise, x1, L.ch);
        const ex = Math.min(EDGE, W - x1);
        if (ex > 0 && p < 1) { o.globalAlpha = .35; o.drawImage(full, x1, y, ex, L.ch, x1, y + rise * 1.6, ex, L.ch); }
        o.restore();
      }
      o.globalAlpha = 1;
      if (t < END + 60) requestAnimationFrame(step); else o.drawImage(full, 0, 0);
    })(t0);
  }

  /* ---------- Share by link (no server): the letter travels inside the link itself ---------- */
  const SC = 120, SR = 75;             // the shared colour map: small enough for a link
  const toB64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const fromB64 = str => Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0));
  async function pipe(bytes, stream) {
    const w = stream.writable.getWriter(); w.write(bytes); w.close();
    return new Uint8Array(await new Response(stream.readable).arrayBuffer());
  }
  async function encodeShare(text, wordIndex, small) {
    const c = document.createElement('canvas'); c.width = SC; c.height = SR;
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(small, 0, 0, SC, SR);
    const px = x.getImageData(0, 0, SC, SR).data, n = SC * SR;
    const grid = new Uint8Array(Math.ceil(n * 1.5));        // 4 bits per colour channel
    for (let i = 0, k = 0; i < n; i++) for (let ch = 0; ch < 3; ch++, k++) { const v = px[i * 4 + ch] >> 4; grid[k >> 1] |= (k & 1) ? v : v << 4; }
    const meta = new TextEncoder().encode(JSON.stringify({ n: text, w: wordIndex, c: SC, r: SR }));
    const all = new Uint8Array(2 + meta.length + grid.length);
    all[0] = meta.length >> 8; all[1] = meta.length & 255; all.set(meta, 2); all.set(grid, 2 + meta.length);
    if (window.CompressionStream) return 'z' + toB64(await pipe(all, new CompressionStream('deflate-raw')));
    return 'r' + toB64(all);
  }
  async function decodeShare(str) {
    let bytes = fromB64(str.slice(1));
    if (str[0] === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    const ml = (bytes[0] << 8) | bytes[1], meta = JSON.parse(new TextDecoder().decode(bytes.subarray(2, 2 + ml))), grid = bytes.subarray(2 + ml);
    const dc = meta.c || 96, dr = meta.r || 60;       // links made earlier used a bigger map
    const small = document.createElement('canvas'); small.width = dc; small.height = dr;
    const sx = small.getContext('2d'), img = sx.createImageData(dc, dr);
    for (let i = 0, k = 0; i < dc * dr; i++) { for (let ch = 0; ch < 3; ch++, k++) { const v = (k & 1) ? grid[k >> 1] & 15 : grid[k >> 1] >> 4; img.data[i * 4 + ch] = v * 17; } img.data[i * 4 + 3] = 255; }
    sx.putImageData(img, 0, 0);
    const up = document.createElement('canvas'); up.width = COLS; up.height = ROWS;
    const ux = up.getContext('2d'); ux.imageSmoothingQuality = 'high'; ux.drawImage(small, 0, 0, COLS, ROWS);
    return { text: String(meta.n), wordIndex: Number(meta.w), small: up };
  }
  async function encodeSharePhoto(text, wordIndex) {   // a small JPEG rides inside the link
    const img = await loadImg(imgURL), k = Math.min(1, 280 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const jpeg = new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', .5))).arrayBuffer());
    const meta = new TextEncoder().encode(JSON.stringify({ n: text, w: wordIndex }));
    const all = new Uint8Array(2 + meta.length + jpeg.length);
    all[0] = meta.length >> 8; all[1] = meta.length & 255; all.set(meta, 2); all.set(jpeg, 2 + meta.length);
    return toB64(all);
  }
  async function openFromPhotoLink(str) {
    show(letter); letter.textContent = 'opening your letter\u2026';
    try {
      const bytes = fromB64(str), ml = (bytes[0] << 8) | bytes[1];
      const meta = JSON.parse(new TextDecoder().decode(bytes.subarray(2, 2 + ml)));
      const url = URL.createObjectURL(new Blob([bytes.subarray(2 + ml)], { type: 'image/jpeg' }));
      renderLetter(String(meta.n), Number(meta.w), { photo: url }, 'photo');
    } catch (e) { letter.textContent = 'This link looks incomplete. Ask your friend to send it again.'; }
  }

  async function openFromLink(str) {
    show(letter); letter.textContent = 'opening your letter\u2026';
    try { const d = await decodeShare(str); renderLetter(d.text, d.wordIndex, { small: d.small }, 'live'); }
    catch (e) { letter.textContent = 'This link looks incomplete. Ask your friend to send it again.'; }
  }

  let renderToken = 0, art = null;   // art = the ASCII version { url, blob }
  async function refresh() {
    if (!imgFile) return;
    const token = ++renderToken;
    let next = null;
    if (mode !== 'photo') {
      try { await document.fonts.load(`300 20px ${FONT}`); } catch (e) {}
      const small = await makeGrid(await loadImg(imgURL));
      const blob = await new Promise(res => renderFull(cellsFrom(small, note.value, 'dense')).toBlob(res, 'image/png'));
      next = { url: URL.createObjectURL(blob), blob, small };
    }
    if (token !== renderToken) { if (next) URL.revokeObjectURL(next.url); return; }
    if (art) URL.revokeObjectURL(art.url);
    art = next;
    out = art ? { url: art.url, blob: art.blob, ascii: true } : { url: imgURL, blob: null, ascii: false };
    previewImg.src = out.url; thumb.src = out.url; thumb.hidden = false;
    previewBox.classList.toggle('ascii', !!art);
    modeHint.textContent = art ? 'Your photo is drawn in your memory\u2019s letters. Your friend taps the picture to read the whole poem.'
      : 'Your friend gets your normal photo.';
    modeHint.hidden = false;
    if (downloads) save.hidden = false;
  }
  modes.addEventListener('click', e => {
    const b = e.target.closest('.mode'); if (!b || b.dataset.mode === mode) return;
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
        chosen = i; send.disabled = false; sendText.textContent = 'send to my friend';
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
    if (!(caps?.db && caps?.assets)) { // no Claude storage here: the letter goes inside the link itself
      send.disabled = true; sendText.textContent = 'making your link\u2026'; pickError.hidden = true;
      try {
        const base = location.href.split('#')[0];
        link.value = art ? base + '#m=' + await encodeShare(note.value.trim(), chosen, art.small)
                         : base + '#p=' + await encodeSharePhoto(note.value.trim(), chosen);
        $('sentHint').textContent = 'Copy the link and paste it into a message. Anyone with the link can open the letter and tap the underlined word.';
        copyText.textContent = 'copy link'; sentImg.src = out.url; save2.hidden = !downloads;
        show(sent);
      } catch (e) {
        pickError.textContent = 'Could not make the link. Try again.'; pickError.hidden = false;
      }
      send.disabled = false; sendText.textContent = 'send to my friend';
      return;
    }
    send.disabled = true; sendText.textContent = 'sending…'; pickError.hidden = true;
    try {
      const doc = { note: note.value.trim(), wordIndex: chosen, created: new Date().toISOString() };
      if (art) {
        const gridBlob = await new Promise(r => art.small.toBlob(r, 'image/png'));
        Object.assign(doc, { mode: 'live', gridId: (await caps.assets.upload(gridBlob)).id });
      } else {
        Object.assign(doc, { mode: 'photo', imageId: (await caps.assets.upload(await shrink(imgFile))).id });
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
  function renderLetter(text, wordIndex, src, kind) { // kind: 'live' (drawn in letters as it opens) | older 'photo' / 'ascii' / 'both'
    letter.classList.remove('open');
    const words = renderText(letter, text);
    const key = words[wordIndex];
    if (!key) return;
    key.classList.add('key');
    key.tabIndex = 0; key.setAttribute('role', 'button'); key.setAttribute('aria-expanded', 'false');
    key.setAttribute('aria-label', key.textContent + ' \u2014 open the picture');
    key.append(makeUnderline());
    const fig = document.createElement('figure');
    fig.className = 'photo' + (kind === 'ascii' || kind === 'live' ? ' ascii' : '') + (kind === 'both' ? ' both' : '');
    if (kind === 'live') buildLive(fig, text, src);
    else {
      const im = document.createElement('img'); im.alt = 'The memory'; im.src = kind === 'ascii' ? src.ascii : src.photo;
      fig.append(im);
      if (kind === 'both' && src.ascii) {
        const ai = document.createElement('img'); ai.className = 'a-img'; ai.alt = 'The memory, drawn in letters'; ai.src = src.ascii;
        const sw = document.createElement('button'); sw.type = 'button'; sw.className = 'swap'; sw.textContent = 'see it in letters';
        sw.addEventListener('click', () => { const on = fig.classList.toggle('show-ascii'); sw.textContent = on ? 'see the photo' : 'see it in letters'; });
        fig.append(ai, sw);
      }
    }
    key.after(fig); // hidden until opened; display:block splits the paragraph around it
    key.addEventListener('click', () => toggle(key, fig));
    key.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(key, fig); } });
    requestAnimationFrame(intro);
  }

  function buildLive(fig, text, src) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.style.aspectRatio = '1 / 1';
    cv.setAttribute('role', 'button'); cv.tabIndex = 0; cv.style.cursor = 'pointer';
    cv.setAttribute('aria-label', 'The memory drawn in letters. Tap to read it.');
    prep(cv);
    const tip = document.createElement('span'); tip.className = 'tip'; tip.textContent = 'tap the picture to read it';
    let full = null, state = 'dense', token = 0;
    const ready = async () => {
      if (full) return full;
      try { await document.fonts.load(`400 20px ${FONT}`); } catch (e) {}
      const small = src.small || await gridFromURL(src.gridURL);
      full = { dense: renderFull(cellsFrom(small, text, 'dense')), poem: renderFull(cellsFrom(small, text, 'poem')) };
      return full;
    };
    const go = async (kind, first) => {
      const my = ++token;
      await ready();
      if (my !== token) return;
      state = kind; tip.textContent = kind === 'dense' ? 'tap the picture to read it' : 'tap to see the picture';
      playWipe(cv, full[kind], kind, first, () => my === token);
    };
    fig._start = () => go('dense', true);   // each time the picture opens it draws itself again
    fig._stop = () => { token++; };
    const flip = () => go(state === 'dense' ? 'poem' : 'dense', false);
    cv.addEventListener('click', flip);
    cv.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
    const sv = document.createElement('button');
    sv.type = 'button'; sv.className = 'swap'; sv.textContent = 'save image'; sv.hidden = true;
    capsReady.then(() => { sv.hidden = !downloads; });
    sv.addEventListener('click', async e => {
      e.stopPropagation();
      try {
        await ready();
        const blob = await new Promise(r => full.dense.toBlob(r, 'image/png'));
        await downloads.save({ filename: 'a-memory.png', data: blob });
      } catch (err) { /* declined or unavailable */ }
    });
    fig.append(cv, tip, sv);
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
      const blob = bid => '/_blob/' + encodeURIComponent(String(bid));
      if (d.mode === 'live' && d.gridId) { renderLetter(String(d.note), Number(d.wordIndex), { gridURL: blob(d.gridId) }, 'live'); return; }
      const kind = d.mode === 'ascii' ? 'ascii' : d.mode === 'both' ? 'both' : 'photo';
      renderLetter(String(d.note), Number(d.wordIndex), { photo: blob(d.imageId), ascii: kind === 'ascii' ? blob(d.imageId) : d.asciiId ? blob(d.asciiId) : null }, kind);
    } catch (e) { letter.textContent = 'This letter could not be opened.'; }
  }

  function route() {
    if (location.hash.startsWith('#m=')) { openFromLink(location.hash.slice(3)); return; }
    if (location.hash.startsWith('#p=')) { openFromPhotoLink(location.hash.slice(3)); return; }
    const m = /^#to-([a-z0-9]+)$/.exec(location.hash);
    if (m) openShared(m[1]);
  }
  addEventListener('hashchange', route);
  route();

  /* ---------- Smooth kinetic text ----------
     The letter writes itself in: every letter rises a little and fades up, one after another in reading order. */
  function intro() {
    if (reduce || letter.hidden) return;
    const chars = [...letter.querySelectorAll('.c')];
    if (!chars.length) return;
    const spread = Math.min(1500, chars.length * 7);
    chars.forEach((c, i) => c.animate(
      [{ opacity: 0, transform: 'translateY(.45em)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 900, delay: i / Math.max(1, chars.length - 1) * spread, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }));
    // the underline draws in just after its word has appeared
    const key = letter.querySelector('.key'), ul = key && key.querySelector(':scope > .ul');
    if (ul) {
      const at = chars.indexOf(key.querySelector('.c')) / Math.max(1, chars.length - 1) * spread + 700;
      ul.animate([{ opacity: 0, clipPath: 'inset(0 100% 0 0)' }, { opacity: 1, clipPath: 'inset(0 0 0 0)' }], { duration: 600, delay: at, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'backwards' });
    }
  }

  /* ---------- Smooth open / close (FLIP per letter) ---------- */
  let busy = false;
  const EASE = 'cubic-bezier(.65, 0, .35, 1)';           // ease-in-out
  const DUR = 1300;
  const center = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const canvasScale = () => $('canvas').getBoundingClientRect().width / $('canvas').offsetWidth || 1;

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
      if (fig._start) setTimeout(() => fig._start(), 900);
      setTimeout(() => fig.scrollIntoView({ behavior: 'smooth', block: 'center' }), 500);
    } else {
      // Photo: a ghost of it lifts back up into the text while the lines close the gap.
      const ghost = fig.cloneNode(true);
      ghost.classList.add('ghost');
      Object.assign(ghost.style, {
        display: 'block', position: 'fixed', margin: 0, left: figBefore.left + 'px', top: figBefore.top + 'px',
        width: figBefore.width + 'px', height: figBefore.height + 'px', zIndex: 4, pointerEvents: 'none'
      });
      const cvs = fig.querySelector('canvas');
      let gi;
      if (cvs) {
        gi = document.createElement('canvas'); gi.width = 700; gi.height = Math.round(700 * cvs.height / cvs.width);
        gi.getContext('2d').drawImage(cvs, 0, 0, gi.width, gi.height);
        gi.style.cssText = 'display:block;width:100%;height:100%;';
        fig._stop && fig._stop();
      } else {
        const vis = fig.classList.contains('show-ascii') ? fig.querySelector('.a-img') : fig.querySelector('img');
        gi = vis.cloneNode(); gi.style.cssText = 'display:block;width:100%;height:100%;object-fit:cover;opacity:1;position:static;';
      }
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
