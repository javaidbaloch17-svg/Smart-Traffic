# Smart Traffic Signals — Hackathon Concept

Nov 21, 2026

## The idea

Traffic signals that count the vehicles waiting on each approach and give green time where it is needed, instead of running a fixed timer. A fixed-timer signal gives an empty road the same green as a jammed one; ours cuts that wasted green and lowers average waiting time.

For the hackathon we show it as an interactive 3D simulation that runs a normal signal and our smart signal side by side on identical traffic, so the improvement is visible and measured, not claimed.

## Prior art

Adaptive signals already run in real cities, so judges will likely have seen "count cars, give the busier side more green." Our pitch has to go past that basic version (next section).

| System | Where | How it works | What we borrow |
| --- | --- | --- | --- |
| SCATS | Sydney, then many cities worldwide | Loop sensors at the stop line; adjusts cycle length and green split per intersection | Green time scaled to measured demand |
| SCOOT | UK (TRL), many UK cities | Sensors upstream predict arriving platoons; tweaks timings every cycle | Look ahead at arriving traffic, not only the queue |
| Surtrac | Pittsburgh (Carnegie Mellon spin-off) | Each intersection plans its own schedule and shares it with neighbours | Neighbouring signals talking to each other |

All from memory; I could not open sources here. Surtrac's pilot reported large cuts in waiting time (roughly 40%), but check the published figure before it goes on a slide.

## What makes ours stand out

We win on two things: decision logic smarter than "busiest side wins," and a measured result against a normal signal. Priorities below are my proposal; the team can re-pick them.

| Improvement | Why it matters | Effort | Priority |
| --- | --- | --- | --- |
| Fairness cap (no starvation) | "Busiest wins" can leave a quiet side road red forever. Score by queue plus waiting time, and cap red at about 90 s. First thing a judge will poke at. | Low | Must |
| Side-by-side measured comparison | Same traffic through a fixed timer and our signal, with live average-wait counters. One hard number ("wait cut by X%") is the strongest slide. | Medium | Must |
| Emergency vehicle priority | An ambulance approaching turns its direction green after a safe yellow. Easy to build, memorable on stage. | Low | Should |
| Clear detection story | Answer to "how do you count cars?": cameras plus a vehicle-detection model such as YOLO, with road sensors as a fallback. Talk track at minimum, a short clip on real footage at best. | Low to high | Should |
| Linked intersections (green wave) | Two or three signals share queue data so clearing one jam does not just move it to the next. Few competing teams will have it. | High | Nice to have |
| Pedestrian phase | A crossing button that slots a walk phase in without wrecking the flow. Shows real-world thinking. | Low | Nice to have |

## How the signal decides

Emergencies come first, then fairness, then demand, and every change of green passes through yellow and all-red. The fixed-timer baseline we compare against simply gives each direction 30 s in turn.

![Smart controller decision: 3 checks in priority order](images/decision-flow.png)

"Switch now?" is yes only when the target differs from the current green and that green has run its 10 s minimum. Otherwise the current green holds and the check repeats a second later.

Each lane's score:

```latex
\text{score} = \text{cars queued} + w \times \text{longest wait in seconds}
```

Starting values to tune in the sim (my proposal):

| Setting | Start value | What it controls |
| --- | --- | --- |
| Min green | 10 s | Stops the signal flip-flopping between lanes |
| Yellow, then all-red | 3 s, then 2 s | Safe clearance between conflicting greens |
| Max red | 90 s | Fairness cap so quiet roads still get served |
| w (wait weight) | 0.2 per second | 10 s of waiting counts like 2 extra queued cars |
| Fixed-timer baseline | 30 s per direction | The normal signal we measure against |

## Presentation plan

We build one interactive 3D web simulation, then screen-record it, which gives us both the live demo and the video. A live demo proves the logic is real; a pre-made animation only looks good.

The screen, roughly:

```
+-----------------------------------------------------------+
|  Avg wait:  FIXED 48 s      SMART 27 s      (-44%)        |
+-----------------------------+-----------------------------+
|        FIXED TIMER          |        SMART SIGNAL         |
|      [3D intersection]      |      [3D intersection]      |
|   queue N 12  E 3  S 9 W 1  |   queue N 4  E 2  S 3 W 1   |
+-----------------------------+-----------------------------+
| [Rush hour: North] [Send ambulance] [Pedestrian] [Speed]  |
+-----------------------------------------------------------+
```

(The numbers in the sketch are placeholders, not results.)

Demo script, about 3 minutes:

1. Normal traffic: both intersections look similar; counters are close.
2. Click "Rush hour: North". The fixed timer backs up; the smart signal stretches the north green and the gap in the counters opens.
3. Point at the quiet east road: it still gets served within the 90 s cap, which shows the fairness rule.
4. Click "Send ambulance". Its direction goes green after a safe yellow.
5. End on the headline number: average wait cut by X% on identical traffic.

The recorded video is our fallback if the venue laptop, projector or Wi-Fi fails; run the demo offline so it needs no internet.

## How we build it

One browser app, no backend: the traffic logic and the 3D view run in the same page, so the demo works offline on any laptop. Stack below is my proposal.

| Part | Tool | Why |
| --- | --- | --- |
| 3D scene | Three.js | Runs in any browser, large community, simple low-poly cars and signals |
| Traffic simulation | Plain JavaScript, fixed time step | Both intersections get the same random seed, so the comparison is fair and repeatable |
| Signal controllers | Two JS modules: fixed timer and smart | Same interface, swapped in; the smart one holds the scoring rules |
| Stats and counters | HTML overlay, optional small chart | Live average wait, max wait, cars cleared per minute |
| Detection (optional) | Python + YOLO on a recorded street clip | Only if the team wants a real-world piece; outputs lane counts |
| Video | Screen recording (OBS or the OS recorder) | Records the finished sim as the backup |

Build order, so there is something demo-able at every step:

1. Flat 2D top-down sim with cars, queues and a fixed timer. Get the counting and waiting stats right first.
2. Add the smart controller and the side-by-side comparison. This is the core result.
3. Swap the 2D view for the 3D scene.
4. Add the ambulance, rush-hour and pedestrian buttons.
5. Polish: camera angles, labels, the headline number. Record the backup video.
6. Stretch: linked intersections, or the YOLO clip.

Suggested split for a team of three or four: one person on the simulation and controllers, one on the 3D scene, one on the slides, pitch and video, and the fourth (if any) on the detection clip.

## Open questions

- [ ] Is the simulation the whole project, or does it showcase a real part (detection on footage, an Arduino model)? This decides where we spend effort.
- [ ] When is the hackathon, and how long is the demo slot?
- [ ] How many people, and who is comfortable with JavaScript or Python?
- [ ] What are the judging criteria (innovation, technical depth, feasibility, presentation)?
- [ ] Will we present on our own laptop, and is a live demo allowed?
