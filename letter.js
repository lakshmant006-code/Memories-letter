(() => {
  const DEFAULT_NOTE = `Dear friend,
I keep thinking about our day in Tucson, hiking up Mount Lemmon together. The ride up was an adventure on its own, winding higher through the mountains as the views opened up around us. The air felt cooler with every turn, and that beautiful breeze made the whole day feel so peaceful. I loved watching you play with Waco and seeing how much fun the two of you had together.
One moment I can still picture clearly is you standing on top of the cliff, taking in the view while smoking a cigar. It felt like the whole mountain had gone quiet for a little while, and we could just enjoy being there. And then there was swimming in the lake, cooling off after the hike and making even more memories together. I’m so glad we got to share that day. It’s one I’ll always remember with a smile.
Your friend,
Lakshman`;

  const $ = id => document.getElementById(id);
  const setup = $('setup'), letter = $('letter'), file = $('file'), drop = $('drop'),
        preview = $('preview'), hint = $('dropHint'), note = $('note'), go = $('go');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let imgURL = null;

  note.value = DEFAULT_NOTE;

  /* ---------- Upload ---------- */
  function takeFile(f) {
    if (!f || !f.type.startsWith('image/')) return;
    if (imgURL) URL.revokeObjectURL(imgURL);
    imgURL = URL.createObjectURL(f);
    preview.src = imgURL; preview.hidden = false; hint.hidden = true;
    go.disabled = false;
  }
  file.addEventListener('change', () => takeFile(file.files[0]));
  ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => takeFile(e.dataTransfer.files[0]));

  go.addEventListener('click', () => {
    if (!imgURL || !note.value.trim()) { note.focus(); return; }
    buildLetter(note.value.trim());
    setup.hidden = true; letter.hidden = false;
    scrollTo({ top: 0 });
  });

  /* ---------- Letter ---------- */
  const KEYWORDS = ['picture', 'photo', 'image', 'snapshot', 'memory', 'moment'];

  function buildLetter(text) {
    letter.textContent = '';
    letter.classList.remove('open');
    const paras = text.split(/\n+/).map(s => s.trim()).filter(Boolean);

    // Pick the word that will carry the underline: first keyword, else a middle word of the longest paragraph.
    let kp = -1, kt = -1;
    const toks = paras.map(p => p.split(/(\s+)/));
    outer: for (const kw of KEYWORDS)
      for (let i = 0; i < toks.length; i++)
        for (let j = 0; j < toks[i].length; j++)
          if (toks[i][j].toLowerCase().replace(/[^a-z]/g, '') === kw) { kp = i; kt = j; break outer; }
    if (kp < 0) {
      kp = paras.reduce((b, p, i) => p.length > paras[b].length ? i : b, 0);
      const words = toks[kp].map((t, j) => [t, j]).filter(([t]) => /\S{5,}/.test(t));
      kt = (words[Math.floor(words.length / 2)] || [0, 0])[1];
    }

    toks.forEach((tokens, i) => {
      const p = document.createElement('p');
      tokens.forEach((t, j) => {
        if (!t) return;
        if (/^\s+$/.test(t)) { p.append(' '); return; }
        const w = document.createElement('span');
        w.className = 'w';
        [...t].forEach(ch => { const c = document.createElement('span'); c.className = 'c'; c.textContent = ch; w.append(c); });
        p.append(w);
        if (i === kp && j === kt) {
          w.classList.add('key');
          w.tabIndex = 0; w.setAttribute('role', 'button'); w.setAttribute('aria-expanded', 'false');
          w.setAttribute('aria-label', t + ' — open the photo');
          const ul = document.createElement('img');
          ul.className = 'ul'; ul.src = 'assets/underline.svg'; ul.alt = ''; ul.draggable = false;
          w.append(ul);
          const fig = document.createElement('figure');
          fig.className = 'photo'; fig.style.margin = '';
          const im = document.createElement('img'); im.src = imgURL; im.alt = 'The memory';
          fig.append(im);
          p.append(fig); // hidden until opened; display:block splits the paragraph around it
          w.addEventListener('click', () => toggle(w, fig));
          w.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(w, fig); } });
        }
      });
      letter.append(p);
    });
  }

  /* ---------- Kinetic open / close (FLIP per letter) ---------- */
  let busy = false;
  const rand = (a, b) => a + Math.random() * (b - a);
  const center = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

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

    // The key word itself: jelly pop
    key.animate([
      { transform: 'scale(1) rotate(0)' }, { transform: 'scale(1.8) rotate(-8deg)', offset: .3 },
      { transform: 'scale(.9) rotate(4deg)', offset: .6 }, { transform: 'scale(1) rotate(0)' }
    ], { duration: 700, easing: 'ease-out' });

    burst(kb, key.textContent);

    if (opening) {
      // Photo: iris-wipe out of the word, with a tumble.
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

  function canvasScale() { return $('canvas').getBoundingClientRect().width / 623 || 1; }

  // Letters of the clicked word explode outward and fade, like confetti.
  function burst(rect, word) {
    const layer = document.body;
    [...word.replace(/[^\p{L}]/gu, '')].forEach((ch, i, arr) => {
      const s = document.createElement('span');
      s.className = 'burst'; s.textContent = ch;
      s.style.cssText = `left:${rect.left + scrollX + (rect.width / arr.length) * i}px; top:${rect.top + scrollY}px; font-size:${rand(22, 44)}px;`;
      layer.append(s);
      const ang = rand(0, Math.PI * 2), d = rand(80, 260);
      s.animate([
        { transform: 'translate(0,0) rotate(0) scale(1)', opacity: 1 },
        { transform: `translate(${Math.cos(ang) * d}px, ${Math.sin(ang) * d - 60}px) rotate(${rand(-540, 540)}deg) scale(${rand(.6, 2)})`, opacity: 0 }
      ], { duration: rand(900, 1500), easing: 'cubic-bezier(.1,.8,.3,1)' }).onfinish = () => s.remove();
    });
  }
})();
