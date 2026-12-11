// Find the Character: bouncing simulation (version 1).
// See PLAN.md for the design. Classic script, so the page also works from file://.
(() => {
  'use strict';

  // ---- Configuration -------------------------------------------------------

  const REGULAR_COUNT = 200;
  const N = REGULAR_COUNT + 1;      // index 0 is the special entity
  const SPECIAL = 0;
  const SPECIAL_SPRITE = 3;         // sprites 0..2 are the regular faces

  const STEP = 1 / 60;              // simulation tick, seconds
  const MAX_FRAME = 0.25;           // clamp long gaps (tab switch, stalls)
  const SPEED_MIN = 60;             // px/s
  const SPEED_MAX = 120;            // px/s
  const MIN_AXIS = 0.15;            // reject near-axis-aligned directions
  const MAX_DPR = 2;
  const BG = '#000';

  // Real art: four image paths (regular A, B, C, special). Use null for a slot
  // with no art yet; it keeps its placeholder face drawn in code. Any file that
  // fails to load also falls back to its placeholder.
  const ART_FILES = ['assets/regular-1.png', 'assets/regular-2.png', 'assets/regular-3.png', 'assets/special.png'];

  // Placeholder faces, same order as the sprite indices.
  const FACES = [
    { fill: '#f7c948', mouth: 'smile' }, // regular A
    { fill: '#5aa9e6', mouth: 'flat' },  // regular B
    { fill: '#7bc96f', mouth: 'o' },     // regular C
    { fill: '#f4a259', mouth: 'x' },     // special
  ];

  // ---- State ---------------------------------------------------------------

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });

  // Structure-of-arrays, allocated once.
  const x = new Float32Array(N);
  const y = new Float32Array(N);
  const vx = new Float32Array(N);
  const vy = new Float32Array(N);
  const sprite = new Uint8Array(N);

  let W = 0, H = 0;     // playfield, CSS px
  let dpr = 1;
  let S = 0;            // entity size, CSS px
  let Sd = 0;           // entity size, device px (sprite bitmap size)
  let maxX = 0, maxY = 0;
  let sprites = [];
  let images = null;    // loaded art, or null

  // ---- Sprites -------------------------------------------------------------

  function makeCanvas(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  function makeFace(size, face) {
    const c = makeCanvas(size);
    const g = c.getContext('2d');
    const r = size / 2;
    const lw = Math.max(1, size / 24);
    const ink = '#1b1b1b';

    g.beginPath();
    g.arc(r, r, r - lw, 0, Math.PI * 2);
    g.fillStyle = face.fill;
    g.fill();
    g.lineWidth = lw;
    g.strokeStyle = ink;
    g.stroke();

    g.fillStyle = ink;
    for (const ex of [r * 0.65, r * 1.35]) {
      g.beginPath();
      g.arc(ex, r * 0.8, r * 0.12, 0, Math.PI * 2);
      g.fill();
    }

    g.lineWidth = lw * 1.5;
    g.lineCap = 'round';
    g.beginPath();
    if (face.mouth === 'smile') {
      g.arc(r, r * 1.0, r * 0.45, Math.PI * 0.2, Math.PI * 0.8);
    } else if (face.mouth === 'flat') {
      g.moveTo(r * 0.6, r * 1.4);
      g.lineTo(r * 1.4, r * 1.4);
    } else if (face.mouth === 'x') {
      const m = r * 0.18;
      g.moveTo(r - m, r * 1.4 - m);
      g.lineTo(r + m, r * 1.4 + m);
      g.moveTo(r + m, r * 1.4 - m);
      g.lineTo(r - m, r * 1.4 + m);
    } else {
      g.arc(r, r * 1.4, r * 0.18, 0, Math.PI * 2);
    }
    g.stroke();
    return c;
  }

  function makeImageSprite(img, size) {
    const c = makeCanvas(size);
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, size, size);
    return c;
  }

  function buildSprites() {
    sprites = FACES.map((face, i) =>
      images && images[i] ? makeImageSprite(images[i], Sd) : makeFace(Sd, face));
  }

  function loadImage(src) {
    return new Promise((resolve) => {
      if (!src) { resolve(null); return; }
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function loadArt() {
    if (!ART_FILES) return Promise.resolve(null);
    return Promise.all(ART_FILES.map(loadImage));
  }

  // ---- Layout --------------------------------------------------------------

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function measure() {
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    S = Math.round(clamp(Math.min(W, H) / 14, 32, 72));
    Sd = Math.round(S * dpr);
    maxX = Math.max(0, W - S);
    maxY = Math.max(0, H - S);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
  }

  // ---- Entities ------------------------------------------------------------

  function spawn() {
    for (let i = 0; i < N; i++) {
      sprite[i] = i === SPECIAL ? SPECIAL_SPRITE : (i - 1) % 3; // 67 / 67 / 66
      x[i] = Math.random() * maxX;
      y[i] = Math.random() * maxY;

      const speed = SPEED_MIN + Math.random() * (SPEED_MAX - SPEED_MIN);
      let cx, cy;
      do {
        const theta = Math.random() * Math.PI * 2;
        cx = Math.cos(theta);
        cy = Math.sin(theta);
      } while (Math.abs(cx) < MIN_AXIS || Math.abs(cy) < MIN_AXIS);
      vx[i] = cx * speed;
      vy[i] = cy * speed;
    }
  }

  function update(dt) {
    for (let i = 0; i < N; i++) {
      let px = x[i] + vx[i] * dt;
      let py = y[i] + vy[i] * dt;

      // Reflect the overshoot so speed is kept exactly; set the sign
      // explicitly so nothing gets stuck in a wall.
      if (px < 0) {
        px = -px;
        vx[i] = Math.abs(vx[i]);
      } else if (px > maxX) {
        px = 2 * maxX - px;
        vx[i] = -Math.abs(vx[i]);
      }
      if (py < 0) {
        py = -py;
        vy[i] = Math.abs(vy[i]);
      } else if (py > maxY) {
        py = 2 * maxY - py;
        vy[i] = -Math.abs(vy[i]);
      }

      x[i] = clamp(px, 0, maxX);
      y[i] = clamp(py, 0, maxY);
    }
  }

  function render() {
    // Draw in device pixels with unscaled sprites: plain copies, no resampling.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Special first, so every regular face is drawn over it.
    ctx.drawImage(sprites[SPECIAL_SPRITE], (x[SPECIAL] * dpr) | 0, (y[SPECIAL] * dpr) | 0);
    for (let i = 1; i < N; i++) {
      ctx.drawImage(sprites[sprite[i]], (x[i] * dpr) | 0, (y[i] * dpr) | 0);
    }
  }

  // ---- Loop ----------------------------------------------------------------

  let acc = 0;
  let last = 0;
  let paused = false;

  function frame(now) {
    if (paused) return;
    let dt = (now - last) / 1000;
    last = now;
    if (dt > MAX_FRAME) dt = MAX_FRAME;
    if (dt < 0) dt = 0;
    acc += dt;

    let ticked = false;
    while (acc >= STEP) {
      update(STEP);
      acc -= STEP;
      ticked = true;
    }
    // Only redraw when the simulation moved: caps drawing at 60 fps on
    // 120/144 Hz screens.
    if (ticked) render();
    requestAnimationFrame(frame);
  }

  function startLoop() {
    paused = false;
    acc = 0;
    last = performance.now();
    requestAnimationFrame(frame);
  }

  // ---- Resize and visibility -----------------------------------------------

  let resizeTimer = 0;
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const oldSd = Sd;
      measure();
      if (Sd !== oldSd) buildSprites();
      for (let i = 0; i < N; i++) {
        x[i] = clamp(x[i], 0, maxX);
        y[i] = clamp(y[i], 0, maxY);
      }
      render();
    }, 100);
  }

  // ---- Title screen and music ----------------------------------------------

  const music = document.getElementById('music');
  const title = document.getElementById('title');
  let started = false;

  // Browsers block sound until the user interacts with the page, so the music
  // starts from the click, tap or key press that dismisses the title screen.
  function syncMusic() {
    if (started && !document.hidden) {
      music.play().catch(() => { /* blocked or unavailable: stay silent */ });
    } else {
      music.pause();
    }
  }

  // Must run inside the click or key handler: browsers only allow fullscreen
  // from a user gesture. Unsupported (e.g. iPhone Safari) or refused: ignore.
  function goFullscreen() {
    const el = document.documentElement;
    const request = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!request || document.fullscreenElement || document.webkitFullscreenElement) return;
    try {
      const result = request.call(el);
      if (result && result.catch) result.catch(() => { /* stay windowed */ });
    } catch (err) { /* stay windowed */ }
  }

  function startGame() {
    if (started) return;
    started = true;
    goFullscreen();
    title.classList.add('hidden');
    syncMusic();
  }

  title.addEventListener('click', startGame);
  title.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      startGame();
    }
  });

  // ---- Start ---------------------------------------------------------------

  function init() {
    measure();
    buildSprites();
    spawn();
    render();
    startLoop();

    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        paused = true;
      } else if (paused) {
        startLoop();
      }
      syncMusic();
    });
    title.focus();
  }

  loadArt().then((loaded) => {
    images = loaded;
    init();
  });
})();
