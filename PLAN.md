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
PLAN.md
```

Icons should be square PNG/WebP with transparency, about 128×128 source size.
If the art isn't ready yet, use placeholder faces (simple colored circles with
eyes, drawn into offscreen canvases) so development isn't blocked.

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
  `v ∈ [vMin, vMax]` (start with 60–180 px/s; tune by feel).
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

## 10. Interaction (finding the special character)

The spec only covers the simulation. A minimal play loop to make it a game:

- **Click/tap** (`pointerdown` on the canvas): convert to canvas coordinates
  and test against the special entity's box (optionally a circle of radius
  `S/2` for a fairer hit).
  - Because the special one is behind the others, a click that lands on it
    counts **even if a regular face is drawn on top**. Otherwise it could be
    impossible to click.
  - **Hit:** freeze the simulation, highlight the special one (draw it again on
    top with a ring), show "Found it in 12.4 s" and a "Play again" button
    that respawns everything.
  - **Miss:** optional small penalty or a brief "nope" flash. Don't punish
    hard.
- A timer in a corner (a DOM overlay is fine; it changes once per second at
  most).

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
2. Asset loader: `Promise.all` on the 4 images, then pre-scale them to
   offscreen canvases. Fall back to procedural placeholder faces if an image
   fails to load.
3. Entity arrays, spawn function, and the mixed 67/67/66 distribution.
4. Fixed-timestep loop, update with wall reflection, render with the special
   drawn first.
5. Resize and devicePixelRatio handling. Pause when the tab is hidden.
6. Click/tap hit test, win state, timer and restart.
7. Profile under CPU throttling and tune `S`, speed range and the render cap.

## 13. Open questions

- **Count:** is it "200 regular + 1 special = 201" (assumed here) or "200
  total including the special"?
- **Win condition:** is click-to-find (section 10) the intended game, or should
  the page only be a screensaver-style simulation for now?
- **Difficulty knobs:** should the number of faces or the speed increase over
  rounds?
- **Art:** are the four icon files already available, and in what size/format?
