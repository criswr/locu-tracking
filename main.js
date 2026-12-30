/*
 * LOCU
 * figure:   one set of points that scroll moves through five geometric loci.
 *           Every point keeps two strings (A and B); each state only changes
 *           where the point and its anchors are.
 * contours: level curves of d1 (op) d2 around two draggable foci.
 * Cyan/magenta separation and slice glitches are driven by scroll speed or
 * input, never by a timer.
 *
 * Phones: a frame must stay cheap. No blend modes, no reading the canvas back,
 * no layout reads while scrolling, and DOM writes only when a value changes.
 */
(() => {
  const $ = (s) => document.querySelector(s);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TAU = Math.PI * 2;
  const INK = '#0a0e14', CYAN = '#00f0ff', MAGENTA = '#ff1fe0';
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

  $('#year').textContent = new Date().getFullYear();

  // Resizing a canvas wipes it, so only do it when its size really changed:
  // Safari fires `resize` every time its toolbar slides in or out.
  const fit = (canvas) => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    const changed = canvas.width !== pw || canvas.height !== ph;
    if (changed) { canvas.width = pw; canvas.height = ph; }
    return { w, h, dpr, changed };
  };

  /* ------------------------------------------------------------- figure */

  const stage = $('.stage'), pin = $('.pin'), canvas = $('#figure'), ctx = canvas.getContext('2d');
  const hero = $('.hero'), definition = $('.definition');
  const steps = [...document.querySelectorAll('.step')];
  const readouts = [...document.querySelectorAll('[data-readout]')];
  const heads = [$('.hero h1'), ...document.querySelectorAll('.step h2')];

  // Scroll progress at which each state is fully reached and starts to leave.
  const HOLDS = [[0, 0.05], [0.2, 0.3], [0.41, 0.52], [0.63, 0.74], [0.86, 1]];

  const tall = matchMedia('(max-width: 900px) and (orientation: portrait)'); // same query as style.css
  let W = 0, H = 0, dpr = 1, narrow = false, N = 72;
  let cx = 0, cy = 0, R = 0;
  let target = 0, progress = 0, speed = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  function measure(size) {
    ({ w: W, h: H, dpr } = size);
    narrow = tall.matches;
    N = Math.min(W, H) < 500 ? 24 : narrow ? 48 : 76; // phones, either way up: fewer lines
    cx = narrow ? W / 2 : W * 0.68;
    cy = narrow ? H * 0.31 : H * 0.51;
    R = narrow ? Math.min(W * 0.36, H * 0.19) : Math.min(W * 0.21, H * 0.34);
  }

  const theta = (u) => -Math.PI / 2 - u * TAU;

  // Each state maps u in [0,1] to [px,py, ax,ay, bx,by].
  const states = [
    (u) => { // string construction of an ellipse; the pointer moves one pin
      const mx = narrow ? W / 2 : W * 0.66, my = narrow ? H * 0.57 : H * 0.55;
      const a = narrow ? W * 0.6 : W * 0.35, b = Math.min(narrow ? H * 0.17 : H * 0.33, a * 0.8);
      const c = Math.sqrt(a * a - b * b);
      const f1x = mx - c - pointer.x * W * 0.03, f1y = my - pointer.y * H * 0.05;
      const f2x = mx + c + pointer.x * W * 0.05, f2y = my + pointer.y * H * 0.14;
      const dx = f2x - f1x, dy = f2y - f1y, half = Math.hypot(dx, dy) / 2;
      const rot = Math.atan2(dy, dx), semi = Math.sqrt(Math.max(a * a - half * half, 900));
      const t = theta(u) - rot, x = a * Math.cos(t), y = semi * Math.sin(t);
      return [(f1x + f2x) / 2 + x * Math.cos(rot) - y * Math.sin(rot),
        (f1y + f2y) / 2 + x * Math.sin(rot) + y * Math.cos(rot), f1x, f1y, f2x, f2y];
    },
    (u) => [cx + R * Math.cos(theta(u)), cy + R * Math.sin(theta(u)), cx, cy, cx, cy],
    (u) => {
      const a = R * 1.24, c = R * 0.92, b = Math.sqrt(a * a - c * c);
      return [cx + a * Math.cos(theta(u)), cy + b * Math.sin(theta(u)), cx - c, cy, cx + c, cy];
    },
    (u) => {
      const f = R * 0.36, x = lerp(-R * 1.28, R * 1.28, u), vy = cy + R * 0.62;
      return [cx + x, vy - (x * x) / (4 * f), cx, vy - f, cx + x, vy + f];
    },
    (u) => {
      const a = R * (narrow ? 1.2 : 1.34), c = a / Math.SQRT2, s = theta(u), k = 1 + Math.sin(s) ** 2;
      return [cx + (a * Math.cos(s)) / k, cy + (a * Math.sin(s) * Math.cos(s)) / k, cx - c, cy, cx + c, cy];
    },
  ];

  function locate(p) { // -> state index and blend towards the next one
    for (let i = 0; i < HOLDS.length; i++) {
      if (p <= HOLDS[i][1]) return [i, 0];
      if (i + 1 < HOLDS.length && p < HOLDS[i + 1][0]) return [i, (p - HOLDS[i][1]) / (HOLDS[i + 1][0] - HOLDS[i][1])];
    }
    return [HOLDS.length - 1, 0];
  }

  function sample(u, i, t) {
    const a = states[i](u);
    if (!t) return a;
    const b = states[i + 1](u);
    // Points leave one after another, so the set travels as a wave.
    const lag = Math.abs(u - 0.5) * 0.5, e = smooth(lag, lag + 0.75, t);
    return a.map((v, k) => lerp(v, b[k], e));
  }

  // The three plates (and the directrix) as paths, so slices can repeat them.
  function paint(lines, dots, split, inkAlpha, directrix) {
    for (const [color, ox, lineAlpha, dotAlpha] of [[CYAN, -2 - split, 0.6, 0.9], [MAGENTA, 2 + split, 0.4, 0.9], [INK, 0, inkAlpha, 1]]) {
      ctx.translate(ox, 0);
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.lineWidth = 1;
      ctx.globalAlpha = lineAlpha; ctx.stroke(lines);
      ctx.globalAlpha = dotAlpha; ctx.fill(dots);
      ctx.translate(-ox, 0);
    }
    if (directrix > 0) {
      const y = cy + R * 0.98;
      ctx.globalAlpha = directrix; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx - R * 1.4, y); ctx.lineTo(cx + R * 1.4, y); ctx.stroke();
    }
  }

  const written = new Map(); // last value written to each element and property
  function write(el, prop, value) {
    let seen = written.get(el);
    if (!seen) written.set(el, seen = {});
    if (seen[prop] === value) return;
    seen[prop] = value;
    if (prop === 'text') el.textContent = value; else el.style.setProperty(prop, value);
  }

  function draw() {
    const [i, t] = locate(progress);
    const weight = (k) => (k === i ? 1 - smooth(0, 0.6, t) : k === i + 1 ? smooth(0.5, 1, t) : 0);
    const lines = new Path2D(), dots = new Path2D();
    for (let k = 0; k < N; k++) {
      const p = sample((k + 0.5) / N, i, t);
      lines.moveTo(p[2], p[3]); lines.lineTo(p[0], p[1]); lines.lineTo(p[4], p[5]);
      dots.rect(p[0] - 2, p[1] - 2, 4, 4);
    }
    const split = clamp(Math.abs(speed) * 1500, 0, narrow ? 12 : 26) * Math.sign(speed || 1);
    const heroW = weight(0);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // At rest a hairline of misregistration stays; scrolling pulls the plates apart.
    const inkAlpha = lerp(0.22, 0.28, heroW);
    paint(lines, dots, split, inkAlpha, weight(3));

    // Slice glitch, only while the plates are apart. Each band is cleared and
    // redrawn shifted; copying the canvas onto itself is far slower on phones.
    const force = clamp((Math.abs(split) - 5) / 20);
    if (force > 0) {
      const step = Math.floor(progress * 260);
      for (let s = 0; s < 6; s++) {
        const r1 = Math.abs(Math.sin((step + s * 17) * 12.9898) * 43758.5453) % 1;
        const r2 = Math.abs(Math.sin((step + s * 31) * 78.233) * 12543.123) % 1;
        const y = Math.floor(r1 * H), h = Math.max(2, Math.floor(4 + r2 * 34));
        const off = Math.round((r2 - 0.5) * 120 * force);
        if (y + h > H || !off) continue;
        ctx.save();
        ctx.beginPath(); ctx.rect(0, y, W, h); ctx.clip();
        ctx.clearRect(0, y, W, h);
        ctx.translate(off, 0);
        paint(lines, dots, split, inkAlpha, weight(3));
        ctx.restore();
      }
    }

    // Tracked point: one pair of strings, measured live.
    const u = 0.5 + 0.4 * Math.sin(progress * 15 + 0.6);
    const q = sample(u, i, t), seen = 1 - heroW;
    if (seen > 0.01) {
      ctx.globalAlpha = seen; ctx.strokeStyle = MAGENTA; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(q[2], q[3]); ctx.lineTo(q[0], q[1]); ctx.lineTo(q[4], q[5]); ctx.stroke();
      ctx.fillStyle = MAGENTA; ctx.fillRect(q[0] - 5, q[1] - 5, 10, 10);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; // lock-on brackets
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.moveTo(q[0] + sx * 15, q[1] + sy * 8); ctx.lineTo(q[0] + sx * 15, q[1] + sy * 15); ctx.lineTo(q[0] + sx * 8, q[1] + sy * 15);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.fillStyle = INK;
    for (const k of [2, 4]) ctx.fillRect(q[k] - 4, q[k + 1] - 4, 8, 8);

    const e1 = Math.hypot(q[0] - q[2], q[1] - q[3]), e2 = Math.hypot(q[0] - q[4], q[1] - q[5]);
    const d1 = Math.round(e1), d2 = Math.round(e1 + e2) - d1;
    const measures = [`d = ${d1}`, `${d1} + ${d2} = ${d1 + d2}`, `${d1} = ${Math.round(e2)}`,
      `${d1} × ${d2} ≈ ${Math.round((e1 * e2) / 100) * 100}`];

    // Whole pixels on phones: each new value repaints the heading.
    const pull = narrow ? Math.round(split * 0.35) : Math.round(split * 0.7) / 2;
    heads.forEach((el, k) => {
      if (weight(k) < 0.01) return;
      write(el, '--split', `${pull}px`);
      if (k) write(readouts[k - 1], 'text', measures[k - 1]);
    });

    // Copy follows the same holds as the figure.
    const show = (el, w, y) => {
      write(el, 'opacity', `${w}`);
      write(el, 'visibility', w < 0.01 ? 'hidden' : 'visible');
      write(el, 'transform', `translateY(${y})`);
    };
    show(hero, heroW, `${-(1 - heroW) * 24}px`);
    show(definition, heroW, '0px');
    steps.forEach((el, k) => {
      const w = weight(k + 1), dir = k + 1 === i ? -1 : 1;
      show(el, w, narrow ? `${(1 - w) * 20 * dir}px` : `calc(-50% + ${(1 - w) * 36 * dir}px)`);
    });
  }

  // Page positions, measured on resize so that scrolling never forces a layout.
  const top = $('.top'), lab = $('.lab');
  const page = { start: 0, range: 1, dark: 0 };
  function locatePage() {
    page.start = stage.getBoundingClientRect().top + scrollY;
    page.range = Math.max(1, stage.offsetHeight - pin.offsetHeight);
    page.dark = lab.getBoundingClientRect().top + scrollY - top.offsetHeight / 2;
  }
  function readScroll() {
    const y = scrollY;
    target = clamp((y - page.start) / page.range);
    top.classList.toggle('top--dark', y > page.dark);
  }

  // Easing runs on elapsed time, so a slow or a 120 Hz screen feels the same.
  // Touch scrolling already has inertia: follow it closely.
  const FOLLOW = matchMedia('(pointer: coarse)').matches ? 60 : 110; // ms
  const ease = (dt, ms) => 1 - Math.exp(-dt / ms);
  let running = false, stale = true, last = 0;
  function tick(now) {
    const dt = last ? clamp(now - last, 1, 64) : 16.7;
    last = now;
    readScroll();
    const before = progress;
    progress = still ? target : lerp(progress, target, ease(dt, FOLLOW));
    if (Math.abs(target - progress) < 0.00005) progress = target;
    const wasFast = speed;
    speed = still ? 0 : lerp(speed, ((progress - before) * 16.7) / dt, ease(dt, 47));
    if (Math.abs(speed) < 0.00002) speed = 0;
    const drift = Math.abs(pointer.tx - pointer.x) + Math.abs(pointer.ty - pointer.y) > 0.001;
    if (drift) {
      pointer.x = lerp(pointer.x, pointer.tx, ease(dt, 230));
      pointer.y = lerp(pointer.y, pointer.ty, ease(dt, 230));
    }
    if (stale || drift || progress !== before || speed !== wasFast) { stale = false; draw(); }
    if (progress !== target || speed || drift) requestAnimationFrame(tick); else { running = false; last = 0; }
  }
  const wake = () => { if (!running) { running = true; requestAnimationFrame(tick); } };

  addEventListener('scroll', wake, { passive: true });
  if (!still && matchMedia('(hover: hover)').matches) {
    addEventListener('pointermove', (e) => {
      if (progress > 0.25) return;
      pointer.tx = (e.clientX / innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / innerHeight) * 2 - 1;
      wake();
    }, { passive: true });
  }

  /* ----------------------------------------------------------- contours */

  const field = $('#field'), map = $('#contours'), mtx = map.getContext('2d');
  const handles = [$('#f1'), $('#f2')], labOut = $('#lab-readout');
  const foci = [{ x: 0.34, y: 0.58 }, { x: 0.64, y: 0.4 }];
  const probe = { x: 0.52, y: 0.78 };
  // Each operation is scaled so its level curves sit a readable distance apart.
  const OPS = {
    sum: { f: (a, b) => a + b, gap: 44, text: (a, b) => `${a} + ${b} = ${a + b}` },
    diff: { f: (a, b) => a - b, gap: 38, text: (a, b) => `${a} − ${b} = ${a - b}` },
    prod: { f: (a, b) => Math.sqrt(a * b), gap: 24, text: (a, b) => `${a} × ${b} = ${a * b}` },
    ratio: { f: (a, b) => Math.log((a + 1) / (b + 1)), gap: 0.22, text: (a, b) => `${a} ÷ ${b} = ${(a / Math.max(b, 1)).toFixed(2)}` },
  };
  let op = 'sum', mw = 0, mh = 0, mdpr = 1, queued = false;

  function trace(grid, cols, rows, cell, level) {
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const k = r * cols + c;
        const a = grid[k] - level, b = grid[k + 1] - level, d = grid[k + cols] - level, e = grid[k + cols + 1] - level;
        if ((a > 0) === (b > 0) && (b > 0) === (e > 0) && (e > 0) === (d > 0)) continue;
        const x = c * cell, y = r * cell, hit = [];
        if ((a > 0) !== (b > 0)) hit.push(x + (cell * a) / (a - b), y);
        if ((b > 0) !== (e > 0)) hit.push(x + cell, y + (cell * b) / (b - e));
        if ((d > 0) !== (e > 0)) hit.push(x + (cell * d) / (d - e), y + cell);
        if ((a > 0) !== (d > 0)) hit.push(x, y + (cell * a) / (a - d));
        for (let h = 0; h + 3 < hit.length; h += 4) { mtx.moveTo(hit[h], hit[h + 1]); mtx.lineTo(hit[h + 2], hit[h + 3]); }
      }
    }
  }

  function drawMap() {
    queued = false;
    const { f, gap, text } = OPS[op], cell = 7;
    const cols = Math.ceil(mw / cell) + 2, rows = Math.ceil(mh / cell) + 2, grid = new Float32Array(cols * rows);
    const [p, q] = foci.map((o) => ({ x: o.x * mw, y: o.y * mh }));
    let lo = Infinity, hi = -Infinity;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const v = f(Math.hypot(c * cell - p.x, r * cell - p.y), Math.hypot(c * cell - q.x, r * cell - q.y));
      grid[r * cols + c] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    mtx.setTransform(mdpr, 0, 0, mdpr, 0, 0);
    mtx.clearRect(0, 0, mw, mh);
    mtx.lineWidth = 1;
    mtx.strokeStyle = '#3d626c';
    mtx.beginPath();
    for (let v = Math.ceil(lo / gap) * gap; v < hi; v += gap) trace(grid, cols, rows, cell, v);
    mtx.stroke();

    const x = probe.x * mw, y = probe.y * mh;
    const a = Math.hypot(x - p.x, y - p.y), b = Math.hypot(x - q.x, y - q.y);
    mtx.globalCompositeOperation = 'lighter';
    mtx.lineWidth = 2;
    for (const [color, off] of [[CYAN, -2], [MAGENTA, 2]]) {
      mtx.save(); mtx.translate(off, 0); mtx.strokeStyle = color;
      mtx.beginPath(); trace(grid, cols, rows, cell, f(a, b)); mtx.stroke(); mtx.restore();
    }
    mtx.globalCompositeOperation = 'source-over';
    mtx.strokeStyle = mtx.fillStyle = '#f2fcff';
    mtx.lineWidth = 1;
    mtx.beginPath(); mtx.moveTo(p.x, p.y); mtx.lineTo(x, y); mtx.lineTo(q.x, q.y); mtx.stroke();
    mtx.fillRect(x - 5, y - 5, 10, 10);

    handles.forEach((el, k) => { el.style.transform = `translate(${foci[k].x * mw}px, ${foci[k].y * mh}px)`; });
    labOut.textContent = text(Math.round(a), Math.round(b));
  }
  const redraw = () => { if (!queued) { queued = true; requestAnimationFrame(drawMap); } };

  const place = (o, e) => {
    const box = field.getBoundingClientRect();
    o.x = clamp((e.clientX - box.left) / box.width, 0.04, 0.96);
    o.y = clamp((e.clientY - box.top) / box.height, 0.06, 0.94);
    redraw();
  };
  let held = null;
  field.addEventListener('pointermove', (e) => place(held ?? probe, e));
  field.addEventListener('pointerdown', (e) => { if (!held) place(probe, e); });
  handles.forEach((el, k) => {
    el.addEventListener('pointerdown', (e) => { held = foci[k]; el.setPointerCapture(e.pointerId); e.stopPropagation(); });
    el.addEventListener('lostpointercapture', () => { held = null; });
    el.addEventListener('keydown', (e) => {
      const move = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] }[e.key];
      if (!move) return;
      e.preventDefault();
      foci[k].x = clamp(foci[k].x + move[0], 0.04, 0.96);
      foci[k].y = clamp(foci[k].y + move[1], 0.06, 0.94);
      redraw();
    });
  });
  document.querySelectorAll('input[name="op"]').forEach((el) => el.addEventListener('change', () => { op = el.value; redraw(); }));

  /* ---------------------------------------------------- contact address */

  // Assembled only when the visitor gets close, so it is never in the source.
  // Without JavaScript the link stays as the support form.
  const mail = $('#mail');
  new IntersectionObserver(([entry], watcher) => {
    if (!entry.isIntersecting) return;
    watcher.disconnect();
    const address = ['software', 'locu.cl'].join(String.fromCharCode(64));
    mail.textContent = address;
    mail.href = `mailto:${address}`;
  }, { rootMargin: '40% 0px' }).observe(mail);

  /* ------------------------------------------------------------- set-up */

  function resize() {
    const figure = fit(canvas), chart = fit(map);
    locatePage();
    if (figure.changed || !W) { measure(figure); stale = true; }
    if (chart.changed || !mw) { ({ w: mw, h: mh, dpr: mdpr } = chart); redraw(); }
    wake();
  }
  new ResizeObserver(resize).observe(document.documentElement);
  addEventListener('resize', resize);
  resize();
  readScroll();
  progress = target;
})();
