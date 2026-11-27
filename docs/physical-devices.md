# Physical devices: building and connecting the model intersection

This guide is for whoever builds the tabletop model and wires it up to the simulation. You need no JavaScript. You flash one Arduino sketch, wire LEDs and buttons, and connect from the app's **Device** panel.

## What you get

| Feature | How it works |
| --- | --- |
| **Live signal lights** | The model's 12 signal LEDs and its walk LED follow the simulation in real time. By default they follow the smart signal. |
| **Buttons on the model** | A pedestrian button and an ambulance button trigger the same actions as the on-screen buttons, on both simulated intersections. |
| **Toy-car sensors (optional)** | An IR sensor at an approach adds a car to that approach in both simulations each time a toy car rolls past. In **toy-car mode** these are the only cars. |
| **Failsafe** | If the browser stops sending, the model flashes yellow like a real signal that has lost its controller. |

The app talks to the board over USB using **Web Serial**. There is no server, Wi-Fi or extra software. It works from the deployed Vercel link and from `localhost`.

## Parts list

| Qty | Part | Notes |
| --- | --- | --- |
| 1 | Arduino Uno or Nano (clones are fine) | Nano clones often use the CH340 USB chip, which may need a driver (see Troubleshooting) |
| 1 | USB cable | It must carry **data**; many phone cables only charge |
| 4 | Red 5 mm LEDs | One per approach |
| 4 | Yellow 5 mm LEDs | |
| 4 | Green 5 mm LEDs | |
| 1 | White 5 mm LED | Walk light |
| 13 | 220 Ω resistors | One per LED |
| 2 | Momentary push buttons | Pedestrian and ambulance |
| 1 | Breadboard and jumper wires | Or solder to perfboard for the final model |
| 3 (optional) | IR obstacle or break-beam modules | Toy-car sensors for N, E and S. See [Toy-car sensors](#toy-car-sensors-optional) for why W is left out |

At most five LEDs are lit at once (one per approach plus walk), so USB power from the laptop is plenty.

## Wiring

**LEDs:** the long leg (anode) goes to the pin through a 220 Ω resistor, and the short leg (cathode) goes to **GND**.
**Buttons:** wire one side to the pin and the other to **GND**. No resistor is needed because the sketch turns on the board's internal pull-up.

| Approach | Red | Yellow | Green |
| --- | --- | --- | --- |
| N (north) | D2 | D3 | D4 |
| E (east) | D5 | D6 | D7 |
| S (south) | D8 | D9 | D10 |
| W (west) | D11 | D12 | D13 |

| Other | Pin |
| --- | --- |
| Walk LED (white) | A0 |
| Pedestrian button | A1 → GND |
| Ambulance button | A2 → GND |
| Car sensor N / E / S (optional) | A3 / A4 / A5 |

Notes:

- **Never use D0 and D1.** They carry the USB serial link to the browser.
- D13 also drives the board's built-in LED, so the on-board LED lights whenever west is green. That's expected.
- To use different pins, edit the pin table at the top of `firmware/smart-signal-arduino/smart-signal-arduino.ino`. It's one array, with comments.

## Flashing the board

1. Install the [Arduino IDE](https://www.arduino.cc/en/software) (version 2.x).
2. Open `firmware/smart-signal-arduino/smart-signal-arduino.ino`.
3. **Tools → Board**: pick *Arduino Uno* or *Arduino Nano*. For a cheap Nano clone that fails to upload, try **Tools → Processor → ATmega328P (Old Bootloader)**.
4. **Tools → Port**: pick the board's port.
5. Click **Upload**.
6. Open **Tools → Serial Monitor** and set it to **115200 baud** with **Newline** line ending. You should see:
   ```
   HELLO smart-signal 1
   ```
   All four yellows should be flashing once a second. That's the failsafe, because nothing is sending yet.
7. Test the LEDs by typing these into the Serial Monitor:
   - `S GRRR 0` makes north green and the others red.
   - `S RGRR 1` makes east green and turns on the walk LED.
   - `?` makes the board reply with its `HELLO` line.

   After 3 s with no new `S` line, the yellows go back to flashing. That's correct.
8. Press each button. The Serial Monitor should print `PED` or `AMB`, once per press.
9. **Close the Serial Monitor before connecting from the browser.** Only one program can hold the port at a time.

## Connecting from the app

| Requirement | Detail |
| --- | --- |
| Browser | **Chrome or Edge on a desktop or laptop.** Web Serial isn't available in Safari, Firefox, or on phones and tablets. |
| Address | The Vercel `https://` link, or `http://localhost` when running locally. Web Serial needs a secure page, and both of these count. |
| User click | The browser only opens the port picker after a click. Connect *before* the demo starts. |

1. Plug the board in.
2. Click **Device** at the right end of the controls bar. The device panel opens.
3. Click **Connect device**, pick the board's port in the browser's pop-up, and click **Connect**.
4. The panel's status changes to **Connected: smart-signal 1**, the dot on the **Device** button turns green, and the serial log shows the lines sent (→) and received (←).
5. Choose which signal the LEDs follow with **Mirror smart** (default) or **Mirror fixed**.

The app sends the signal state on every change and also once a second as a heartbeat. The heartbeat keeps going while the simulation is paused, so a paused demo keeps its lights. If the model starts flashing yellow while connected, the tab has stopped sending (see Troubleshooting).

## Two traffic modes

The **Traffic** switch at the left of the controls bar decides where cars come from. The LEDs, buttons and sensors work in both modes.

| | **Simulated** (default) | **Toy cars** |
| --- | --- | --- |
| Cars come from | Random traffic, plus any toy cars from the sensors | Only the sensors, the **Add car** buttons, and the `N` `E` `S` `W` keys |
| Rush hour | Available | Hidden, because it scales random traffic |
| LEDs | Follow the mirrored signal | Same |
| Good for | The headline comparison and the measured numbers | Showing that the physical model drives the screen |

Switching modes starts a fresh run with empty roads, and the device stays connected. Each toy car that passes a sensor appears 160 m up that road in **both** views and drives to the stop line, about 12 s at 1× speed. Then each signal serves it on its own schedule.

Who decides what, so you can explain it to a judge: the **software** always makes the signal decision, from the cars in the simulation. In toy-car mode every one of those cars came from your model. The LEDs then show that decision. The sensors count cars arriving; they don't measure the physical queue at the stop line, and the toy cars don't stop at red on their own. Move them by hand to match the screen.

West has no sensor on an Uno (see [Toy-car sensors](#toy-car-sensors-optional)), so use **Add car → W** or the `W` key for west-bound cars.

## Protocol reference

Use this to build your own device without reading the app's code, for example on an ESP32, a Raspberry Pi Pico, or anything else that shows up as a USB serial port.

**Link:** 115200 baud, 8N1. One command per line, ending in `\n`; `\r\n` also works. Commands are case-insensitive, extra spaces are fine, and unknown lines are ignored on both sides.

### App → device

| Line | Meaning | Example |
| --- | --- | --- |
| `S <N><E><S><W> <walk>` | Signal state. One letter per approach in the order **N, E, S, W**: `R` red, `Y` yellow, `G` green. `<walk>` is `1` during the pedestrian walk phase, otherwise `0`. Sent on every change and as a 1 s heartbeat. | `S GRRR 0` north green<br>`S RRYR 0` south yellow<br>`S RRRR 1` all red, walk on |

During the walk phase every approach is red, so a walk line is always `S RRRR 1`.

**Device-side rule:** if no valid `S` line arrives for 3 s, treat the link as lost: flash all yellows and turn walk off. The supplied firmware also answers a lone `?` with its `HELLO` line, which is handy from a serial monitor.

### Device → app

| Line | What the app does | Example |
| --- | --- | --- |
| `HELLO <name> <version>` | Shows the device in the device panel. Send it on boot. | `HELLO smart-signal 1` |
| `PED` | Requests a pedestrian walk on both intersections, as the on-screen button does | `PED` |
| `AMB` | Sends an ambulance and the app picks the approach | `AMB` |
| `AMB <dir>` | Sends an ambulance on approach `N`, `E`, `S` or `W` | `AMB E` |
| `RUSH <dir>` | Turns on rush hour for that approach | `RUSH N` |
| `RUSH -` | Turns rush hour off | `RUSH -` |
| `CAR <dir>` | Adds one car on that approach in both simulations | `CAR S` |

The supplied firmware sends `HELLO`, `PED`, `AMB` and, with sensors enabled, `CAR`. `AMB <dir>` and `RUSH` are there for custom devices, such as a rush-hour switch or one ambulance button per approach.

## Toy-car sensors (optional)

1. In the sketch, change `#define USE_CAR_SENSORS 0` to `1` and upload again.
2. Wire IR modules whose output goes **LOW when a car is in front of them**. Most IR obstacle modules and break-beam receivers work this way. Connect VCC to 5 V, GND to GND, and OUT to A3 (N), A4 (E) or A5 (S).
3. Place each sensor at the start of its approach, so a toy car rolling *towards* the intersection trips it.

Each trigger sends `CAR <dir>`, and one car appears on that approach in both simulations. One trigger is counted per sensor per 300 ms, so a single toy car isn't counted twice.

**Pin limitation on the Uno:** after the LEDs and buttons, only A3–A5 are free, so **west has no sensor**. Your options:

- Use an **Arduino Mega** or an **ESP32**, which have plenty of pins. Update the pin table and add W.
- **Free a pin.** For example, drop the walk LED and move the W sensor to A0. This needs a small edit to the sketch.
- On a **Nano**, A6 and A7 look free but are analog-only and can't be read with `digitalRead`, so the sketch doesn't use them.

## Building the model

| Topic | Suggestion |
| --- | --- |
| Size | A **40 × 40 cm** board is big enough to see from the judges' table. If you use model cars, **1:87 (H0)** scale gives realistic roads about 8–9 cm wide per lane pair. |
| Signal heads | Put one head per approach, facing oncoming traffic. 3D-print a small housing with three 5 mm holes stacked red, yellow, green from the top, or use folded black card. Hot-glue the LEDs from behind. |
| Walk light | Mount the white LED on a pole at a corner crosswalk. |
| Buttons | Put the pedestrian button by the crosswalk and the ambulance button at the board's edge, labelled clearly. |
| Orientation | **Match the app.** At the default camera, north is the top of the screen. Put the N approach at the far side of the board from where the presenter stands, and label each approach N/E/S/W. |
| Traffic side | The 3D view drives on the **right**. If you lay out lane markings or park toy cars, keep them on the right-hand side of each road so the model and the screen agree. |
| Cables | Run the LED wires under the board through small holes, and keep the Arduino and breadboard underneath or behind it. |

## Demo-day checklist

- [ ] The laptop is charged or plugged in, and the board is powered from the laptop's USB port, not a hub that sleeps.
- [ ] Use the same data cable you tested with, and bring a spare.
- [ ] Before going on stage, open the app in Chrome or Edge, open **Device → Connect device**, and check the status reads **Connected: smart-signal 1**.
- [ ] Press both model buttons and check the actions appear on screen.
- [ ] If you'll demo toy-car mode, switch **Traffic → Toy cars** and roll a car past each sensor. One car per pass should appear on that road.
- [ ] Mirror is set to the signal you want to show (normally **Mirror smart**).
- [ ] The Serial Monitor and any other serial program are closed.
- [ ] The recorded demo video is on the laptop as a fallback.

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| No port in the browser's picker | The cable only charges, so swap it for a data cable. CH340 clone boards need the CH340 driver on some systems, so install it and replug. Also check you're in Chrome or Edge on desktop. |
| "Failed to open serial port" | Another program holds the port, usually the Arduino Serial Monitor. Close it, or quit the IDE, and connect again. |
| LEDs flash yellow while connected | The app has stopped sending. Chrome slows timers in tabs that stay hidden for several minutes, and battery saver can too, so keep the app's tab in front. If the cable was bumped, the status shows **Device unplugged**: plug it back in and connect again. |
| The wrong LEDs light | Check the wiring against the pin table above, or edit the pin table in the sketch to match your wiring. |
| An LED never lights | It's in backwards (long leg goes to the pin side), or the resistor is missing or loose. |
| One press sends two `PED`/`AMB` | Contact bounce longer than the 30 ms debounce. Raise `DEBOUNCE_MS` in the sketch (try 50). |
| One toy car makes two cars | Raise `CAR_LOCKOUT_MS` (try 500), or move the sensor so the car passes it cleanly. |
| Upload fails on a Nano clone | Select **Processor → ATmega328P (Old Bootloader)**. |
