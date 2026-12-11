# Find the Character — Plan

A single-page browser game. 200 "regular" faces bounce around the screen; one
"special" face is hidden among them, always drawn **behind** everything else.
The player has to spot it.

## 1. Goals and constraints

- One HTML page, no build step, no framework, no dependencies. Opening
  `index.html` (or serving the folder statically) is enough.
- Runs smoothly on cheap hardware: low-end Chromebooks, old Android phones,
  integrated graphics.
- Simulation speed is the same on every machine, whatever the display refresh
  rate (60 Hz, 120 Hz, 144 Hz) or a slow device.

## 2. Rendering choice: Canvas 2D

**Use one full-screen `<canvas>` with the 2D context.** Do not use one DOM element per character.

Why canvas wins here:

| Concern | 201 DOM `<img>` elements | One canvas |
|---|---|---|
| Per-frame cost | 201 style writes, then the browser does style recalc, layer management and compositing for every element | 201 `drawImage` calls into one bitmap, which is very cheap |
| Memory | One compositor layer per element if promoted (`will-change`), which costs a lot of GPU memory on weak devices | One backing store |
| Z-order control | `z-index`, which works but adds work | Draw order: draw the special one first and it sits underneath |
| Predictability | Depends on browser heuristics for layer promotion | Same cost every frame, easy to profile |

201 `drawImage` calls of small, pre-scaled bitmaps per frame cost very
little even on a weak GPU or a software rasterizer. DOM with
`transform: translate3d` can come close on good hardware, but it falls off a
cliff when the browser runs out of layers or memory. That is what happens on
cheap devices.

Ways to keep canvas cheap:

1. **Pre-scale the sprites once.** On load, draw each icon into an offscreen
   canvas (or `createImageBitmap` with `resizeWidth/Height`) at exactly the
   size it is drawn on screen (× devicePixelRatio). Each frame is then an
   unscaled copy with no resampling.
2. **Integer coordinates.** Round x/y in `drawImage` (`x | 0`) to avoid
   sub-pixel filtering.
3. **Cap devicePixelRatio** at 2 (`Math.min(devicePixelRatio, 2)`) so 3× phone
   screens don't push 9× the pixels.
4. **Opaque context:** `canvas.getContext('2d', { alpha: false })` and fill a
   solid background each frame. This is cheaper than `clearRect` on a
   transparent canvas.
5. **No per-frame allocations:** entities live in flat arrays (or one
   `Float32Array` for x, y, vx, vy) created once, so the garbage collector never
   pauses the game.
6. No shadows, filters, `globalAlpha` changes or rotation in the hot loop.

## 3. File layout

```
index.html        page, canvas, minimal CSS, <script src="game.js">
game.js           all game logic (plain ES module or classic script)
assets/
  regular-1.png   regular face A
  regular-2.png   regular face B
  regular-3.png   regular face C
  special.png     the face to find
  music.m4a       background music loop (present)
PLAN.md
```

There is no art yet, so **version 1 draws placeholder faces in code** and
needs no image files. Each face is a colored circle with eyes and a mouth,
drawn once into an offscreen canvas at size `S × dpr`:

| Sprite | Placeholder look |
|---|---|
| Regular A | yellow, smile |
| Regular B | blue, flat mouth |
| Regular C | green, open "o" mouth |
| Special | similar palette to the regulars (orange with an X for a mouth), so it doesn't stand out too much |

The `assets/` folder above is where real art goes later. When it exists, list
the four paths in `ART_FILES` at the top of `game.js` (use `null` for a slot
without art, so the page requests no missing files). The loader tries those files first and falls back to the placeholders for any
that fail to load. Real icons should be square PNG/WebP with transparency,
about 128×128 source size. Swapping art in then needs no other code
changes.

## 4. Entities

```js
// Structure-of-arrays, allocated once
const N = 201;                      // 200 regular + 1 special
const x  = new Float32Array(N);
const y  = new Float32Array(N);
const vx = new Float32Array(N);     // pixels per second
const vy = new Float32Array(N);
const sprite = new Uint8Array(N);   // 0..2 = regular faces, 3 = special
```

- **Index 0 is the special entity.** It is drawn first, so it is underneath
  everything else.
- Indices 1–200 are regular entities, split as evenly as possible across the 3
  faces: 67 / 67 / 66. Assign them round-robin (`(i - 1) % 3`) so the faces mix.
- All entities have the same size `S` (in CSS pixels), derived from the
  viewport, for example `S = clamp(32, min(w, h) / 14, 72)`. The special one is
  the same size as the regular ones, so size gives it away.

## 5. Spawning (on page load)

All entities are created in the same tick, before the first frame is drawn:

- **Position:** uniform random within the playfield, fully on-screen:
  `x ∈ [0, W − S]`, `y ∈ [0, H − S]`.
- **Velocity:** random direction `θ ∈ [0, 2π)`, random speed
  `v ∈ [vMin, vMax]` (currently 60–120 px/s; tune by feel).
  `vx = cos θ · v`, `vy = sin θ · v`.
  Reject near-axis-aligned directions (|vx| or |vy| < 15% of v) so nothing
  slides along an edge forever.
- The special entity uses the same random rules as the regular ones. Its
  movement must not stand out.

## 6. Game loop: fixed timestep, regulated

Use `requestAnimationFrame` for drawing and a **fixed-timestep accumulator**
for simulation, so motion is the same at any refresh rate:

```js
const STEP = 1 / 60;          // simulation tick, seconds
const MAX_FRAME = 0.25;       // clamp after tab switch or stalls
let acc = 0, last = performance.now();

function frame(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > MAX_FRAME) dt = MAX_FRAME;
  acc += dt;
  while (acc >= STEP) { update(STEP); acc -= STEP; }
  render();
  requestAnimationFrame(frame);
}
```

- On 120/144 Hz screens the simulation still runs at 60 ticks/s, so speed is
  the same everywhere.
- **Implemented:** the page redraws only on frames where at least one tick
  ran, which caps drawing at 60 fps on fast screens.
- **Optional render cap:** to save battery and heat on weak devices, skip
  `render()` when less than about 16 ms has passed since the last render. Also
  consider a 30 fps "low-power" mode (`STEP = 1/30`) if profiling shows weak
  devices struggling. Interpolation between ticks isn't needed at these
  speeds.
- Pause when `document.hidden` (the `visibilitychange` event) and reset `last` on
  resume so entities don't jump.

## 7. Movement and wall bouncing

Per tick, for each entity:

```js
x[i] += vx[i] * dt;
y[i] += vy[i] * dt;

if (x[i] < 0)        { x[i] = -x[i];              vx[i] =  Math.abs(vx[i]); }
else if (x[i] > W-S) { x[i] = 2*(W-S) - x[i];     vx[i] = -Math.abs(vx[i]); }
if (y[i] < 0)        { y[i] = -y[i];              vy[i] =  Math.abs(vy[i]); }
else if (y[i] > H-S) { y[i] = 2*(H-S) - y[i];     vy[i] = -Math.abs(vy[i]); }
```

- Reflect the overshoot back into the field rather than just clamping, so
  speed is kept exactly. Setting the sign explicitly (`Math.abs`) stops an
  entity from getting stuck vibrating in a wall.
- **No entity-to-entity collision.** Entities overlap and pass through each
  other freely. The loop stays O(N) with no spatial structures.

## 8. Drawing order

```js
function render() {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  // special first, so it sits behind everything
  ctx.drawImage(sprites[3], x[0] | 0, y[0] | 0);
  for (let i = 1; i < N; i++) {
    ctx.drawImage(sprites[sprite[i]], x[i] | 0, y[i] | 0);
  }
}
```

The ordering among the regular faces doesn't matter. The only rule is that the special one is drawn first.

## 9. Resize handling

- On `resize` (debounced about 100 ms): update `W`, `H`, set the canvas backing
  size to `W·dpr × H·dpr`, apply `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`,
  and re-render the pre-scaled sprites if `S` changed.
- Clamp every entity back inside the new bounds so none is stranded
  off-screen.
- Use `100dvh` / `innerHeight` so mobile browser chrome doesn't hide the
  bottom edge.

## 10. Background music

**Track:** `assets/music.m4a`, AAC-LC, 48 kHz stereo, about 134 kbps,
35 s long, 574 KB. It loops for as long as the page is open.

- **Format:** AAC in an `.m4a` file at about 128 kbps stereo. It plays in every
  current browser, including iOS Safari, and is smaller than an MP3 of the same
  quality. Optionally list an Opus `.webm` (about 96 kbps, smaller still)
  first, with the `.m4a` as the fallback `<source>`.
- **Playback:** a plain `<audio loop preload="none">` element. It streams and
  decodes a little at a time, which costs much less memory than decoding the
  whole track into a Web Audio buffer (a 3-minute track decoded is about
  70 MB). Use Web Audio only for a short (under 30 s) loop that has to be
  perfectly seamless. Lossy files often have a tiny gap at the loop point.
- **Autoplay:** browsers block sound until the user interacts with the page.
  An opaque title screen showing only the game name covers the
  canvas on load (no faces visible, no button); a click or tap anywhere on it,
  or Enter/Space, dismisses it, starts the music and puts the page into fullscreen (where the browser supports it; the canvas follows the resize). There is no on-screen music toggle and no saved preference: the music
  plays from the start click until the page is closed.
- Pause the music when the tab is hidden, together with the simulation, and
  resume it when the tab is shown again.
- **For this track:** start with `<audio loop>`. If a gap is audible at the
  loop point, switch to Web Audio (`decodeAudioData` and an
  `AudioBufferSourceNode` with `loop = true`). Decoded, 35 s at 48 kHz stereo
  is about 13 MB, which is acceptable even on cheap devices.

## 11. Performance budget and verification

- Target: steady 60 fps on a low-end device (for example a 4-year-old budget
  Android phone or a Celeron Chromebook) with 201 entities.
- Per-frame work: 201 position updates + 201 `drawImage` + 1 `fillRect`.
  Expect well under 2 ms of script time.
- Verify with the DevTools Performance panel using 4×/6× CPU throttling. The
  frame should show no layout, no style recalc and no GC.
- Stress test: temporarily set the count to 2,000 to confirm headroom.

## 12. Build steps

1. `index.html` with a full-viewport canvas, no scrollbars
   (`margin:0; overflow:hidden`), and touch-action disabled on the canvas.
2. Placeholder face generator: 4 offscreen canvases at size `S × dpr`. Add an
   optional image loader that uses `assets/` files when present.
3. Entity arrays, spawn function, and the mixed 67/67/66 distribution.
4. Fixed-timestep loop, update with wall reflection, render with the special
   drawn first.
5. Resize and devicePixelRatio handling. Pause when the tab is hidden.
6. Profile under CPU throttling and tune `S`, speed range and the render cap.
7. Title screen and background music (section 10).

## 13. Decisions

- **Count:** 201 entities, 200 regular plus 1 special.
- **Scope of version 1:** the bouncing simulation only. There is no clicking,
  timer or win state yet.
- **Title screen:** a basic opaque black (`#000`) overlay with only the game name, "FIND LUIGI", in a big bold font. The page and canvas background are also `#000`. The
  whole overlay is the click target. The simulation runs hidden behind it. It exists mainly to satisfy browser
  autoplay rules, so the music can start without a toggle on screen.
- **Art:** the special face is `assets/special.png` (256×256 RGBA, a cut-out
  photo face). Regular A, B and C are `assets/regular-1.png`,
  `assets/regular-2.png` and `assets/regular-3.png` (256×256 RGBA; each face
  is cropped and centred on the canvas so it isn't stretched). The code-drawn
  placeholders (section 3) remain as the fallback if an image fails to load,
  and `ART_FILES` accepts `null` for a slot without art.
- **Colour normalization:** the four photos are colour-matched offline, before
  they are committed, so no face stands out by tint. In CIELAB, each face's
  mean and spread of lightness and colour (opaque pixels only) are moved 80%
  of the way to the average of the four, then colour saturation is cut to 80%.
  Every face is also cropped to its outline and fitted to 256 px, so all are
  the same height. The special face is then narrowed from 234 to 205 px wide
  (height unchanged) so its outline is closer to the regulars (177-194 px). New art should get the same treatment. The game itself does
  no colour processing at runtime.

## 14. Future: finding the special character

Not part of version 1. Notes for when it is added:

- **Click/tap** (`pointerdown`): test the pointer against the special entity's
  box, or a circle of radius `S/2`. A click on it counts **even when a regular
  face is drawn on top**, because it is always at the back.
- **Hit:** freeze, draw the special one again on top with a ring, show the time
  taken and a "Play again" button that respawns everything.
- **Miss:** a brief "nope" flash at most.
- **Timer:** a DOM overlay in a corner, updated at most once per second.
- **Difficulty:** more faces or higher speed in later rounds.
