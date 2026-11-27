# 3D builder guide

This guide is for whoever owns the 3D scene: changing how it looks, adding things to it, and keeping it matched to the physical model. For wiring and flashing the model itself, see [physical-devices.md](physical-devices.md).

You don't need to touch the simulation. The scene only *reads* the simulation's state each frame and draws it, so you can't break the measured result from here.

## How the picture is made

| File | What it does |
| --- | --- |
| `src/view/geometry.js` | World layout: where the stop lines, lanes and signal heads are, and `carPose()`, which turns "car on approach N, 120 m along" into x, z and heading. Covered by `tests/view.test.js`. |
| `src/view/scene.js` | Builds **one** intersection: ground, roads, paint, signal heads, buildings, trees, cars, ambulances, pedestrians. `update()` is called every frame. |
| `src/view/stage.js` | One WebGL renderer and one camera for both views. Each intersection is drawn into its own panel's rectangle, so both views always move together. Also holds the camera presets. |
| `src/main.js` | The loop: steps the sim, calls each view's `update()`, renders, and updates the HUD five times a second. |

There are two scenes, one per signal, built by the same function. The smart one is created with `showDetection: true`, which draws the blue camera zones. Anything you add appears in both, which is what keeps the comparison fair to the eye.

## Coordinates

Units are metres. The origin is the centre of the intersection.

```
                 −z  (north, top of the screen)
                  │
     spawn N  ────┤  z = −170
                  │
     stop line ───┤  z = −10        each approach: 160 m of road, then the stop line
                  │
  −x (west) ──────┼────── +x (east)        y is up
                  │
                 +z  (south)
```

- Roads are one lane each way, 3.5 m per lane, and traffic keeps **right** by default. Add `?side=left` to the URL for left-hand traffic.
- A car's simulated position `s` is the distance its **front bumper** has travelled from its spawn point. The stop line is at `s = 160`. `carPose(dir, s)` gives you the world position. The scene subtracts half a car length so the mesh's centre sits right.
- Every mesh's "forward" is **+z** in its own frame. `pose.heading` is the y-rotation that points it down its road.

## What the scene can read each frame

`update(ix, alpha, realDt)` receives one intersection from the sim:

| Field | Meaning |
| --- | --- |
| `ix.cars` | `[{ id, dir, type, s, v, wait, crossed }]`. `type` is `'car'` or `'ambulance'`, `v` is in m/s and `wait` is seconds spent stopped. |
| `ix.signal.aspect(d)` | `'R'`, `'Y'` or `'G'` for approach `d` (`'N'`, `'E'`, `'S'`, `'W'`) |
| `ix.signal.walking`, `ix.signal.pedPending` | Walk phase running, or a pedestrian waiting |
| `ix.signal.phase`, `ix.signal.elapsed` | `'green'`, `'yellow'`, `'allRed'` or `'walk'`, and seconds in that phase |
| `ix.backlog[d]` | Cars queued beyond the end of the visible road |
| `ix.lanes[d]` | What the smart signal's camera sees: `{ queue, longestWait, redTime, ambulance }` |
| `ix.controller.reason` | The smart signal's last decision: `'demand'`, `'fairness'`, `'ambulance'`, `'walk'` or `'hold'` |

The sim steps every 0.1 s, but frames come faster. `alpha` is the time since the last step, so draw cars at `s + v × alpha` to keep them gliding instead of jumping.

## Recipes

### Change how cars look

The car is two boxes, `geo.body` and `geo.cabin`, at the top of `scene.js`. Paint colours come from `PAINTS`, picked by car id, so a car keeps the same colour in both views. All ordinary cars are drawn as one `InstancedMesh` per part, so 300 cars cost two draw calls. Keep it that way when you change them.

### Swap the boxes for a real car model

Export a low-poly car (under about 2,000 triangles) as a single-mesh `.glb`, front facing +z, and put it in `public/models/car.glb`. Then, in `addCars()` in `scene.js`, after `bodies` is created:

```js
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

new GLTFLoader().loadAsync('/models/car.glb').then((gltf) => {
  gltf.scene.updateMatrixWorld(true);
  let mesh;
  gltf.scene.traverse((o) => (mesh ??= o.isMesh ? o : undefined));
  const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  g.computeBoundingBox();
  const size = g.boundingBox.getSize(new THREE.Vector3());
  const k = CAR.length / size.z; // scale to a 4.5 m car
  g.scale(k, k, k).computeBoundingBox();
  const { min, max } = g.boundingBox;
  g.translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2); // centred, wheels on y = 0
  bodies.geometry = g;
  cabins.visible = false; // the model has its own windows
});
```

Per-car paint still works, because `setColorAt` tints whatever material the instanced mesh uses. Keep the file small: it's bundled into the deployed site, and the demo has to load offline. Do the same in `makeAmbulance()` for an ambulance model.

### Add a camera angle

Add an entry to `CAMERAS` in `stage.js`. It shows up in the **Camera** control and in the `C` shortcut automatically. The default camera must keep north at the top of the screen, because the physical model is laid out to match it.

### Add scenery

Use `addSurroundings()` as the pattern. Draw from the seeded `rng` so both views get exactly the same scenery. Keep anything tall out of the first 20 m beside each road, or it will hide the queues from the bird's-eye camera. Use `InstancedMesh` for anything repeated, like trees.

### Show a label in the world

`textSprite()` draws on a canvas and shows it as a badge that stays the same size on screen. `addBacklogTag()` is a worked example: it floats "+12" over a road when cars are queued beyond it, and only redraws when the number changes.

### Make the signals easier to see

The heads are scaled 1.6× in `addSignalHead()`. Real heads are tiny from the bird's-eye camera, so the coloured strip just behind each stop line (`addStopGlow()`) is what carries the state on a projector. Keep both if you restyle them.

## Keeping the screen and the model in sync

The physical model mirrors one of the two signals (smart by default) over USB; see [physical-devices.md](physical-devices.md). For the audience to connect the two:

| On screen | On the model |
| --- | --- |
| North at the top of the default camera | N approach on the far side of the board, labelled |
| Traffic keeps right (or `?side=left`) | Toy cars and lane markings on the same side |
| One signal head per approach, at the stop line on the driver's side | Same: one head per approach, facing the oncoming cars |
| Stop-line strip glows red, yellow or green | The matching LED |
| Pedestrians cross on all four zebras during the walk phase | The white walk LED is on (`S RRRR 1`) |
| **Device** button dot turns green when connected | The model stops flashing yellow |

If you 3D-print the signal heads, here is a size that works with standard parts. It is a suggestion; nothing has been printed yet.

- A housing about 12 × 10 × 31 mm, open at the back for the wires.
- Three 5.2 mm holes (snug for 5 mm LEDs) 9 mm apart, red at the top.
- A short hood over each hole.
- A socket underneath for a 5 mm tube or straw, so the LED legs can run down the pole.

## Performance

The demo has to run smoothly on whichever laptop you present from.

- **Draw calls.** All cars are 2 calls, trees 2, and lane paint 2. Buildings and signal heads are separate meshes, about 70 per scene, which is fine. Avoid adding hundreds of separate meshes; use instancing.
- **Shadows.** One 2048² shadow map per scene, covering ±140 m. If frame rate drops, lower `sun.shadow.mapSize` in `addLights()` to 1024 first.
- **Pixel ratio** is capped at 2 in `stage.js`. On a weak laptop with a 4K screen, cap it at 1.5.
- **8× speed** runs 80 sim steps per second, only 1 or 2 per frame. The 3D side does the same work at any speed, so if the demo stutters, the bottleneck is drawing, not the sim.

Check on the presenting laptop: open the browser's performance monitor (Chrome DevTools → More tools → Performance monitor) and keep frames near 60 fps at 8×.

## Recording the backup video

The concept doc's demo script, with the matching keys:

| Step | Do | Key |
| --- | --- | --- |
| 1. Normal traffic, both look similar | Open `/?seed=1&speed=2`, wait about 60 s | `2` sets 2× speed |
| 2. Rush hour from the north | Click **Rush hour → N**; the fixed side backs up and the counters split | `R` |
| 3. The quiet road still gets served | Point at E or W: its waiting count never builds and "Longest wait" stays under 90 s on the smart side | |
| 4. Ambulance | Click **Send ambulance**; the smart side shows "ambulance first" | `A` |
| 5. Headline | End on the **Wait cut** number | |

Other keys: `Space` pauses, `P` presses the pedestrian button, `C` cycles the camera, `1` to `4` set the speed, `T` switches between simulated traffic and toy cars only, and `N` `E` `S` `W` add one car on that approach. Every run with the same `seed` replays exactly the same traffic, so you can retake a shot and get the same numbers.

Record with OBS or the OS screen recorder at the projector's resolution. 1920×1080 works well, with the browser in full screen (F11, or ⌃⌘F on a Mac).

## Before you push

Run `npm test`. The geometry tests catch the easy mistakes: cars on the wrong side of the road, facing backwards, or stop lines in the wrong place. Then run `npm run dev` and look at all three cameras.
