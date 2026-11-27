# How the smart signal decides

The smart signal is `src/sim/controllers/smart.js`. It runs once per simulated second while a green is settled, and it only picks *which* approach goes next. The signal head (`src/sim/signal.js`) always runs yellow 3 s, then all-red 2 s, before the new green, so neither controller can skip the clearance.

## The rules, in order

```mermaid
flowchart TD
    A[Read every lane: cars in camera range,<br/>longest wait, red time, ambulance] --> M{Current green has run<br/>its 10 s minimum?}
    M -- no --> H[Keep current green]
    M -- yes --> B{Ambulance near?}
    B -- yes --> T1[Target: nearest ambulance's lane]
    B -- no --> D{Current lane still has cars<br/>and green < 40 s?}
    D -- yes --> P1[Plan: keep current green]
    D -- no --> P2[Plan: top-score waiting lane<br/>score = cars + 0.2 × longest wait]
    P1 --> F{Deadline check:<br/>can every waiting lane still get<br/>green within the 90 s cap?}
    P2 --> F
    F -- yes --> T2[Follow the plan]
    F -- no --> T3[Target: most urgent lane]
    T1 --> S[Yellow 3 s, all-red 2 s,<br/>walk if pending, then switch]
    T2 --> S
    T3 --> S
```

1. **Minimum green.** Nothing changes until the current green has run 10 s. This stops the signal flip-flopping between lanes.
2. **Emergency.** An ambulance anywhere on an approach wins. If two are coming, the nearer one goes first.
3. **Demand.** The green stays while its lane still has cars in the camera zone, up to 40 s (*gap-out* and *max green*, as real actuated signals use). After that it goes to the waiting lane with the top score, `cars + 0.2 × longest wait in seconds`.
4. **Fairness: the deadline check.** Before following that plan, the signal checks whether every waiting lane could still get its green inside the 90 s cap. It assumes the lanes are served most-urgent first, each green lasting long enough to clear its queue (about 2 s plus 2 s per car, at least the 10 s minimum), plus 5 s of clearance per switch and 10 s for a pending walk. If any lane would miss the cap, the most urgent lane goes next instead. The signal plans to beat the cap by 3 s.
5. **Pedestrians.** A walk request is served at the next change of green. If a pedestrian has waited 60 s, the smart signal makes a change happen to serve them.

"How urgent" is measured as `min(red time, longest wait)`. Using the red time stops a lane that was *just* served from counting as starved because one leftover car has a long total wait.

## Why this differs from the concept doc's flowchart

The concept doc's rule was "after the 10 s minimum, switch to the top-score lane; a lane red for 90 s jumps the queue". Built literally, it fails the two things a judge will poke at. These are measured results, from runs of the sim:

| Problem with the literal rule | What happened in the sim | Fix |
| --- | --- | --- |
| Under rush hour, every side road is soon over the fairness threshold, so the signal switches after every 10 s minimum green. | 5 s of clearance for every 10 s of green. Capacity collapsed and side-road cars waited **217 to 275 s**, three times the cap. | Keep the green while its lane is still busy, up to 40 s. |
| A fixed starvation threshold can't see two or three lanes coming due at once. With a 70 s threshold, the signal still served the busy main road in between. | The last lane in line missed the cap, with waits up to **111 s**. | Replace the threshold with the deadline check, which plans for all waiting lanes together. |
| Rush hour at 2.8× the traffic gridlocked *both* signals: the fixed timer averaged 240 to 300 s of waiting. | Neither signal could cope, so the demo showed no contrast. | Rush hour is now 2× (520 cars/h from the north). The fixed timer backs up and the smart signal copes. |

The scratch scripts behind these numbers were throwaway. The behaviour they found is now pinned by tests: `tests/controllers.test.js` covers each rule with hand-computed numbers, and `tests/world.test.js` asserts the pitch claims end to end.

## Results

Run `npm run measure`. It runs 30 seeds × 30 simulated minutes per scenario and takes about 8 s. Last run:

| Scenario | Fixed timer avg wait | Smart avg wait | Wait cut (mean, worst seed) | Longest wait of any car (fixed / smart) |
| --- | --- | --- | --- | --- |
| Normal traffic | 43 s | 15 s | **66%**, 59% | 146 s / **87 s** |
| Rush hour from the north | 144 s | 20 s | **86%**, 82% | 618 s / **88 s** |
| Normal, ambulance every 2 min | 43 s | 16 s | 62%, 54% | 146 s / 87 s |

Ambulances (420 in total) waited 43 s on average at the fixed timer and 1 s at the smart signal. Throughput is the same in normal traffic (12.3 vs 12.5 cars/min); under rush hour the smart signal moves more cars (16.6 vs 14.4 cars/min).

### Against a better-tuned fixed timer

The baseline in the concept doc (30 s per direction) is not the best a fixed timer can do. If a judge asks, these are the numbers against other fixed greens, again over 30 seeds:

| Fixed green per direction | Normal: fixed / smart | Cut | Rush: fixed / smart | Cut |
| --- | --- | --- | --- | --- |
| 10 s | 67 s / 15 s | 78% | 259 s / 20 s | 92% |
| **15 s (best fixed)** | **31 s / 15 s** | **52%** | 186 s / 20 s | 90% |
| 20 s | 33 s / 15 s | 55% | 154 s / 20 s | 87% |
| 30 s (the demo) | 43 s / 15 s | 66% | 144 s / 20 s | 86% |

So the honest one-liner for the slide is: *"About half the waiting of the best fixed timer we could tune, two-thirds less than a typical 30 s one, and no car ever waits more than 90 s."*

## Settings

All in `SIGNAL` in `src/sim/config.js`.

| Setting | Value | Where it came from |
| --- | --- | --- |
| `minGreen` | 10 s | Concept doc |
| `yellow`, `allRed` | 3 s, 2 s | Concept doc |
| `maxRed` | 90 s | Concept doc (the fairness cap) |
| `waitWeight` | 0.2 per second | Concept doc |
| `fixedGreen` | 30 s | Concept doc (the baseline) |
| `maxGreen` | 40 s | Tuned in the sim: 35 to 50 s behaved much the same, and 40 s gives the busy road long greens without starving the others |
| `fairnessMargin` | 3 s | Tuned: 0 s missed the cap by up to 0.6 s on half the rush-hour seeds |
| `startupTime`, `perCarTime` | 2 s, 2 s | Measured: a standing queue clears 4 cars in 10 s, 9 in 20 s, 14 in 30 s |
| `walk`, `pedMaxWait` | 8 s, 60 s | My call |

## What the sim leaves out

Say these before a judge does.

- **One lane each way, straight through only.** There are no turns and no lane changes. Each approach gets its own green in turn (split phasing). Many real junctions run this way, and it's the simplest safe scheme for a model.
- **The camera is perfect within 90 m.** A real detector (YOLO on a camera, or loop sensors) miscounts. The controller only needs a rough count and the waiting time, which makes it tolerant of that, but this hasn't been measured.
- **One intersection.** Linked intersections (the green wave) are still a stretch goal.
- **The numbers come from a simulation.** Cars follow the Intelligent Driver Model, a standard traffic-research car-following model, with arrivals at random (Poisson) times. This is a fair like-for-like comparison, not a forecast for a real junction.
