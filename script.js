(() => {
  const fit = document.getElementById('fit');
  const canvas = document.getElementById('canvas');
  const eye = document.getElementById('eye');
  const pupil = document.getElementById('pupil');

  const DESIGN_W = 623;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Desktop = a real hovering pointer. Phones/tablets get the automatic "looking around".
  const hasMouse = matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* Fit the 623px design to narrow screens */
  function resize() {
    const s = Math.min(1, window.innerWidth / DESIGN_W);
    canvas.style.transform = `scale(${s})`;
    fit.style.height = canvas.offsetHeight * s + 'px';
    canvas.style.marginRight = -(DESIGN_W * (1 - s)) + 'px';
  }
  addEventListener('resize', resize);
  resize();
  new ResizeObserver(resize).observe(canvas); // content grows when the photo opens

  /* Pupil (Vector 32).  Offsets are in design px, relative to its resting spot.
     The eye opening is wide but short, so the travel is an ellipse. */
  const RX = 40, RY = 5;
  let tx = 0, ty = 0, cx = 0, cy = 0;

  function lookToward(clientX, clientY) {
    const r = pupil.getBoundingClientRect();
    const s = canvas.getBoundingClientRect().width / DESIGN_W; // current scale
    // Pupil's resting centre = current centre minus current offset
    const px = r.left + r.width / 2 - cx * s;
    const py = r.top + r.height / 2 - cy * s;
    const dx = clientX - px, dy = clientY - py;
    const dist = Math.hypot(dx, dy) || 1;
    const k = Math.min(dist / (260 * s), 1); // looks further as the cursor moves away
    tx = (dx / dist) * RX * k;
    ty = (dy / dist) * RY * k;
  }

  if (hasMouse && !reduceMotion) {
    addEventListener('pointermove', e => lookToward(e.clientX, e.clientY), { passive: true });
    document.addEventListener('mouseleave', () => { tx = 0; ty = 0; });
  }

  function wander() {
    // Mobile / idle: glance somewhere new, sometimes back to centre.
    if (Math.random() < 0.25) { tx = 0; ty = 0; }
    else {
      const a = Math.random() * Math.PI * 2, k = 0.4 + Math.random() * 0.6;
      tx = Math.cos(a) * RX * k; ty = Math.sin(a) * RY * k;
    }
    setTimeout(wander, 900 + Math.random() * 1800);
  }
  if (!hasMouse && !reduceMotion) wander();

  (function frame() {
    cx += (tx - cx) * 0.16;
    cy += (ty - cy) * 0.16;
    pupil.style.transform = `translate(${cx.toFixed(2)}px, ${cy.toFixed(2)}px)`;
    requestAnimationFrame(frame);
  })();

  /* Blink: Group 1 (open) <-> Group 4 (closed) */
  function blink() {
    eye.classList.remove('is-reopening');
    eye.classList.add('is-closed');
    setTimeout(() => {
      eye.classList.add('is-reopening');
      eye.classList.remove('is-closed');
      // sometimes a quick double blink
      const next = Math.random() < 0.18 ? 220 : 2200 + Math.random() * 3600;
      setTimeout(blink, next);
    }, 110);
  }
  if (!reduceMotion) setTimeout(blink, 1500);
})();
