// Smart Signal — firmware for the tabletop model intersection.
//
// The web app sends the live signal state over USB serial; this sketch
// lights the matching LEDs and reports button presses (and, optionally,
// toy cars passing a sensor) back to the app. One command per line,
// 115200 baud. Protocol: docs/physical-devices.md.
//
//   app → device   S <N><E><S><W> <walk>   e.g. "S GRRR 0"
//                  ?                       device answers with HELLO
//   device → app   HELLO smart-signal 1 | PED | AMB | CAR <dir>
//
// Board: Arduino Uno or Nano (any 5 V AVR board with these pins works).

// Set to 1 to report toy cars from IR sensors on A3–A5 (see below).
#ifndef USE_CAR_SENSORS
#define USE_CAR_SENSORS 0
#endif

// ---- Pin table: change these to match your wiring ------------------------
// Never use pins 0 and 1: they carry the USB serial link.

//                               red  yellow  green
const uint8_t LED_PINS[4][3] = {
  {  2,  3,  4 },  // N
  {  5,  6,  7 },  // E
  {  8,  9, 10 },  // S
  { 11, 12, 13 },  // W  (13 is also the board's built-in LED)
};
const uint8_t WALK_LED_PIN = A0;    // white "walk" LED
const uint8_t PED_BUTTON_PIN = A1;  // push button to GND → "PED"
const uint8_t AMB_BUTTON_PIN = A2;  // push button to GND → "AMB"

#if USE_CAR_SENSORS
// IR break-beam or reflective obstacle modules, output LOW when a car is
// there. An Uno has only three pins left, so W gets no sensor. For W, use a
// Mega or ESP32, or free a pin (e.g. drop the walk LED and put W on A0).
// Nano note: its A6/A7 are analog-only and can't be read with digitalRead.
const uint8_t CAR_SENSOR_PINS[3] = { A3, A4, A5 };
const char CAR_SENSOR_DIRS[3] = { 'N', 'E', 'S' };
#endif

// ---- Timing ---------------------------------------------------------------
const unsigned long BAUD = 115200;
const unsigned long FAILSAFE_MS = 3000;          // no valid "S" line for this long → flash yellow
const unsigned long FLASH_HALF_PERIOD_MS = 500;  // 1 Hz flash: 500 ms on, 500 ms off
const unsigned long DEBOUNCE_MS = 30;
#if USE_CAR_SENSORS
const unsigned long CAR_LOCKOUT_MS = 300;        // one car per sensor per 300 ms
#endif

const char HELLO[] = "HELLO smart-signal 1";

// ---- State ----------------------------------------------------------------
enum { RED = 0, YELLOW = 1, GREEN = 2 };

uint8_t aspects[4] = { RED, RED, RED, RED };  // N, E, S, W
bool walkOn = false;
bool haveState = false;  // false until the first valid "S" line
unsigned long lastStateMs = 0;

// Fixed line buffer; a line longer than this is dropped whole.
const uint8_t MAX_LINE_LENGTH = 32;
char lineBuf[MAX_LINE_LENGTH + 1];
uint8_t lineLen = 0;
bool lineOverflow = false;

struct Button {
  uint8_t pin;
  const char *message;
  uint8_t stable;       // debounced level
  uint8_t lastReading;  // raw level last loop
  unsigned long lastChangeMs;
};
Button buttons[] = {
  { PED_BUTTON_PIN, "PED", HIGH, HIGH, 0 },
  { AMB_BUTTON_PIN, "AMB", HIGH, HIGH, 0 },
};
const uint8_t BUTTON_COUNT = sizeof(buttons) / sizeof(buttons[0]);

#if USE_CAR_SENSORS
uint8_t carLastReading[3] = { HIGH, HIGH, HIGH };
unsigned long carLastFireMs[3];
#endif

// ---- Parsing --------------------------------------------------------------
int aspectIndex(char c) {
  if (c == 'R') return RED;
  if (c == 'Y') return YELLOW;
  if (c == 'G') return GREEN;
  return -1;
}

// "S GRRR 0" (already upper-cased and trimmed). Applies it only if the
// whole line is valid.
bool applySignalLine(const char *s) {
  if (*s++ != 'S' || *s != ' ') return false;
  while (*s == ' ') s++;

  uint8_t next[4];
  for (uint8_t i = 0; i < 4; i++) {
    int a = aspectIndex(s[i]);
    if (a < 0) return false;
    next[i] = (uint8_t)a;
  }
  s += 4;
  if (*s != ' ') return false;
  while (*s == ' ') s++;
  if (*s != '0' && *s != '1') return false;
  bool walk = *s++ == '1';
  if (*s != '\0') return false;

  for (uint8_t i = 0; i < 4; i++) aspects[i] = next[i];
  walkOn = walk;
  return true;
}

void handleLine(char *line) {
  // Upper-case, turn tabs and CR into spaces, then trim both ends.
  for (char *p = line; *p; p++) {
    if (*p >= 'a' && *p <= 'z') *p -= 'a' - 'A';
    if (*p == '\t' || *p == '\r') *p = ' ';
  }
  while (*line == ' ') line++;
  uint8_t n = strlen(line);
  while (n > 0 && line[n - 1] == ' ') line[--n] = '\0';

  if (n == 0) return;
  if (line[0] == '?' && n == 1) {
    Serial.println(HELLO);
    return;
  }
  if (applySignalLine(line)) {
    haveState = true;
    lastStateMs = millis();
  }
  // Anything else is ignored.
}

void readSerial() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n') {
      if (!lineOverflow) {
        lineBuf[lineLen] = '\0';
        handleLine(lineBuf);
      }
      lineLen = 0;
      lineOverflow = false;
    } else if (lineOverflow) {
      // keep dropping until the end of this line
    } else if (lineLen >= MAX_LINE_LENGTH) {
      lineOverflow = true;
      lineLen = 0;
    } else {
      lineBuf[lineLen++] = c;
    }
  }
}

// ---- Inputs ---------------------------------------------------------------
void pollButton(Button &b, unsigned long now) {
  uint8_t reading = digitalRead(b.pin);
  if (reading != b.lastReading) {
    b.lastReading = reading;
    b.lastChangeMs = now;
  }
  if (reading != b.stable && now - b.lastChangeMs >= DEBOUNCE_MS) {
    b.stable = reading;
    if (b.stable == LOW) Serial.println(b.message);  // fire on press only
  }
}

#if USE_CAR_SENSORS
void pollCarSensors(unsigned long now) {
  for (uint8_t i = 0; i < 3; i++) {
    uint8_t reading = digitalRead(CAR_SENSOR_PINS[i]);
    bool falling = reading == LOW && carLastReading[i] == HIGH;
    if (falling && now - carLastFireMs[i] >= CAR_LOCKOUT_MS) {
      Serial.print("CAR ");
      Serial.println(CAR_SENSOR_DIRS[i]);
      carLastFireMs[i] = now;
    }
    carLastReading[i] = reading;
  }
}
#endif

// ---- Outputs --------------------------------------------------------------
// Like a real controller that loses contact: with no fresh state, flash
// all four yellows and keep the walk light off.
void showLights(unsigned long now) {
  bool failsafe = !haveState || now - lastStateMs >= FAILSAFE_MS;
  bool flashOn = (now / FLASH_HALF_PERIOD_MS) % 2 == 0;

  for (uint8_t i = 0; i < 4; i++) {
    for (uint8_t k = 0; k < 3; k++) {
      bool on = failsafe ? (k == YELLOW && flashOn) : (aspects[i] == k);
      digitalWrite(LED_PINS[i][k], on ? HIGH : LOW);
    }
  }
  digitalWrite(WALK_LED_PIN, (!failsafe && walkOn) ? HIGH : LOW);
}

// ---- Arduino entry points -------------------------------------------------
void setup() {
  for (uint8_t i = 0; i < 4; i++) {
    for (uint8_t k = 0; k < 3; k++) pinMode(LED_PINS[i][k], OUTPUT);
  }
  pinMode(WALK_LED_PIN, OUTPUT);
  for (uint8_t i = 0; i < BUTTON_COUNT; i++) pinMode(buttons[i].pin, INPUT_PULLUP);

#if USE_CAR_SENSORS
  for (uint8_t i = 0; i < 3; i++) {
    pinMode(CAR_SENSOR_PINS[i], INPUT_PULLUP);
    carLastFireMs[i] = millis() - CAR_LOCKOUT_MS;  // so the first car counts at once
  }
#endif

  Serial.begin(BAUD);
  Serial.println(HELLO);
  showLights(millis());  // flashing yellow until the app starts sending
}

void loop() {
  readSerial();
  unsigned long now = millis();
  for (uint8_t i = 0; i < BUTTON_COUNT; i++) pollButton(buttons[i], now);
#if USE_CAR_SENSORS
  pollCarSensors(now);
#endif
  showLights(now);
}
