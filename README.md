# Smart Signal

### Contributors/Team Members
- [Muhammad Javaid](https://github.com/javaidbaloch17-svg)
- [Laiba Mahtab](https://github.com/laibamahtab16-sketch)
- [Ammemah Naeem](https://github.com/ammemah365naeem)
- [Syeda Zubia Sajid](https://github.com/zubiasajid)
- [Ramsha Saleem]()

--

A fixed-timer traffic signal and a smart signal, side by side in 3D, on **identical** traffic, with the waiting time measured live. Built from [the hackathon concept](docs/smart-traffic-signals-concept.md).

The smart signal counts the cars waiting on each approach and gives green where it's needed. It never lets a car wait more than 90 s, and it gives ambulances priority. A tabletop model with real LEDs can mirror it over USB. Its buttons and sensors feed back in, and in **toy-car mode** the only traffic is the toy cars you roll past the model's sensors.

Measured over 30 seeds × 30 simulated minutes each (`npm run measure`):

| Scenario | Fixed timer | Smart signal | Wait cut | Longest wait (fixed / smart) |
| --- | --- | --- | --- | --- |
| Normal traffic | 43 s | 15 s | **66%** | 146 s / 87 s |
| Rush hour from the north | 144 s | 20 s | **86%** | 618 s / 88 s |

Against the best fixed timer we could tune (15 s per direction), the smart signal still cuts waiting by 52% in normal traffic and 90% in rush hour. See [docs/smart-controller.md](docs/smart-controller.md).

## Run it

Needs Node 20.19 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # the simulation, controllers, protocol and view maths
npm run measure    # the numbers above, ~8 s
```

### Controls

| Control | Key | Does |
| --- | --- | --- |
| Traffic: Simulated / Toy cars | `T` | Where cars come from: random traffic, or only the model's sensors. Switching starts a fresh run |
| Rush hour Off / N / E / S / W | `R` toggles N | Twice the traffic from one approach (simulated traffic only) |
| Add car N / E / S / W | `N` `E` `S` `W` | One car on that approach, in both views. The buttons show in toy-car mode; the keys work in both modes |
| Send ambulance | `A` | An ambulance from a random approach, in both views |
| Pedestrian | `P` | Presses the crossing button at both intersections |
| Speed 1× 2× 4× 8× | `1`–`4` | Simulation speed |
| Pause, Restart, New traffic | `Space` | Restart replays the same traffic; New traffic picks a new seed |
| Camera | `C` | Bird's-eye, top-down, street. Drag to orbit, scroll to zoom |
| Device | | Connect the physical model (Chrome or Edge on desktop) |

URL options, handy for recording: `/?seed=4&speed=2&rush=N&side=left&traffic=toy`.

## Deploy on Vercel

It's a static Vite site with no backend. Vercel detects it with no settings: the build command is `npm run build` and the output is `dist`, both pinned in `vercel.json`.

```bash
vercel          # preview deployment
vercel --prod   # production
```

Or push to GitHub and import the repo in the Vercel dashboard. The physical model works from the deployed `https://` URL too, because the browser talks to it directly over USB (Web Serial).

## Demo offline

Venue Wi-Fi fails. Run from a local build:

```bash
npm run build
npm run preview    # http://localhost:4173, needs no internet
```

Opening `dist/index.html` straight from disk won't work, because browsers block module scripts on `file://`. Web Serial works on `localhost`.

## Project layout

```
src/
  sim/                 the simulation: no DOM, fully tested
    config.js          every timing and rate in one place
    traffic.js         seeded arrivals, shared by both intersections
    signal.js          signal head: green → yellow → all-red → green, walk phase
    intersection.js    cars (Intelligent Driver Model), queues, wait statistics
    controllers/       fixed.js (30 s each) and smart.js (the decision rules)
    world.js           the side-by-side comparison
  view/                Three.js: scene.js, stage.js (shared camera), geometry.js
  ui/                  chart and number formatting
  devices/             protocol.js (tested) and serial.js (Web Serial bridge)
  main.js              the loop and the controls
firmware/smart-signal-arduino/   Arduino Uno/Nano sketch for the model
scripts/measure.js     headless benchmark over many seeds
tests/                 Vitest
docs/
  smart-traffic-signals-concept.md   the original concept
  smart-controller.md                how the smart signal decides, and the measurements
  3d-builder-guide.md                changing the 3D scene and matching it to the model
  physical-devices.md                parts, wiring, flashing and connecting the model
```
