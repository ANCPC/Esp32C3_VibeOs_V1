// ============================================================================
// CONTINUUM V5 — ESP32 firmware  (FINAL / working)
//  Protocol (matches PC):
//    Audio  : [BB 44  L0..7  R0..7  flags  build  vol  XOR(2..20)]          22 B
//    Command: [CC DD  type  plen  payload..  XOR(type,plen,payload..)]      5+plen B
//    Status : [AA 55  01  04  temp  mode  override  thermal  XOR(2..7)]     9 B
//  Status sent at 4 Hz (was 1 Hz) so the GUI temp is responsive.
//
//  V6 = V5 + "ContinuumOS" web desktop (see os.h).  Changes to the V5 core are
//  all tagged  [V6]  — USB protocol, LED visuals and status packets are untouched.
//  Everything else (visuals, colours, beats, tint, pulses, thermal guard,
//  hardware passthrough) is identical to your V5.
// ============================================================================
#include <Adafruit_NeoPixel.h>
#include <driver/gpio.h>
#include <rom/gpio.h>
#include <math.h>
#include <WiFi.h>   // [V6]

#define SIGNAL_IN_PIN   3
#define LED_OUT_PIN     7
#define NUM_LEDS       42

#ifdef SIG_IN_FUNC_98_IDX
  #define BYPASS_SIGNAL_IDX SIG_IN_FUNC_98_IDX
#else
  #define BYPASS_SIGNAL_IDX SIG_IN_FUNC228_IDX
#endif

#define MAX_TEMP_C       60.0f
#define RESUME_TEMP_C    50.0f
#define SIGNAL_TIMEOUT   5000UL
#define BEAT_MAX         255    // 100 %
#define OTHER_MAX        191    // 75 % of beat
#define STATUS_INTERVAL  250UL  // 4 Hz (was 1000 ms)

Adafruit_NeoPixel strip(NUM_LEDS, LED_OUT_PIN, NEO_GRB + NEO_KHZ800);

enum SystemMode {
  MODE_PASSTHROUGH = 0,
  MODE_IDLE        = 1,
  MODE_MUSIC       = 2,
  MODE_OFF         = 3,
  MODE_SOLID       = 4
};

// ── State ──────────────────────────────────────────────────────────────────
unsigned long lastSignalTime      = 0;
unsigned long lastAudioPacketTime = 0;
unsigned long lastStatusTime      = 0;
bool  hardwareBypassActive = false;
float currentTemp          = 25.0f;   // smoothed for display
float rawTemp              = 25.0f;   // used for safety thresholds
bool  thermalShutdown      = false;

bool      masterOverride   = false;
SystemMode forcedMode      = MODE_IDLE;
SystemMode actualMode      = MODE_IDLE;

uint8_t solidR = 255, solidG = 100, solidB = 200;
uint8_t masterBrightness = 255;

uint8_t L_bands[8]  = {0};
uint8_t R_bands[8]  = {0};
float   smoothL[8]  = {0};
float   smoothR[8]  = {0};
uint8_t systemVolume = 100;
uint8_t currentFlags = 0;

float smoothTint   = 0.0f;
int   domColorR    = 0, domColorG = 0, domColorB = 0;

// ── LED maps ───────────────────────────────────────────────────────────────
const int ledDist[42] = {
   2,  3,  4,  5,  6,  7,  8,  9, 10, 11, 12, 13, 14,
  15, 16, 17, 18, 19, 20, 19, 18, 17, 16, 15, 14,
  13, 12, 11, 10,  9,  8,  7,  6,  5,  4,  3,  2,  1,
   0,  0,  1,  2
};
const int leftSideLEDs[]  = {35,34,33,32,31,30,29,28,27,26,25,24,23,22,21,20,19};
const int leftBandMap[]   = { 7, 7, 6, 6, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 0, 0, 0};
const int rightSideLEDs[] = { 1, 2, 3, 4, 5, 6, 7, 8, 9,10,11,12,13,14,15,16,17,18};
const int rightBandMap[]  = { 7, 7, 6, 6, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 0, 0, 0, 0};
const int buttonPanelLEDs[] = {36,37,38,39,40,0};

#define MAX_PULSES 12
struct Pulse { float pos, r, g, b, intensity; bool active; };
Pulse pulses[MAX_PULSES];

float glowPos = 0.0f;
float glowVel = 0.40f;
float phase   = 0.0f;

#include "os.h"   // [V6] web desktop, file system, terminal, Wi-Fi/BLE, thermal settings

// ── Spectrum colour (original palette) ────────────────────────────────────
void getSpectrumColor(int band, uint8_t val, int &r, int &g, int &b) {
  r = 0; g = 0; b = 0;
  if (val < 5) return;
  if (band <= 2) {
    r = val; g = (band == 2) ? val / 2 : 0;        // bass: red → orange
  } else if (band <= 5) {
    r = (band == 5) ? val : 0; g = val;            // mids: green → yellow
  } else {
    r = (band == 7) ? val / 2 : 0; b = val;        // treble: blue → violet
  }
}

// ── Beat pulse trigger ────────────────────────────────────────────────────
void triggerPulse(float r, float g, float b, float amp) {
  for (int i = 0; i < MAX_PULSES; i++) {
    if (!pulses[i].active) {
      pulses[i].active = true;
      pulses[i].pos = 0.0f;
      pulses[i].r = r; pulses[i].g = g; pulses[i].b = b;
      pulses[i].intensity = amp;
      return;
    }
  }
}

// ── Dominant-tint update ──────────────────────────────────────────────────
void updateDominantTint() {
  int maxB = 0; uint8_t maxV = 0; uint32_t sumV = 0;
  for (int b = 0; b < 8; b++) {
    uint8_t v = max(L_bands[b], R_bands[b]);
    sumV += v;
    if (v > maxV) { maxV = v; maxB = b; }
  }
  float otherAvg = (sumV - maxV) / 7.0f;

  float target = 0.0f;
  if (maxV > 100 && otherAvg > 5.0f) {
    float ratio = (float)maxV / otherAvg;
    if (ratio > 2.5f) {
      float r = (ratio - 2.5f) / 2.5f; if (r > 1.0f) r = 1.0f;
      float loud = (maxV - 100.0f) / 155.0f; if (loud > 1.0f) loud = 1.0f;
      target = r * loud * 0.65f;
    }
  }
  if (target > smoothTint) smoothTint = target;
  else smoothTint = smoothTint * 0.90f + target * 0.10f;

  getSpectrumColor(maxB, 255, domColorR, domColorG, domColorB);
}

void applyTint(int &r, int &g, int &b, int val) {
  if (smoothTint < 0.01f) return;
  float s = (float)val / 255.0f;
  int tR = (int)(domColorR * s);
  int tG = (int)(domColorG * s);
  int tB = (int)(domColorB * s);
  r = (int)(r * (1.0f - smoothTint) + tR * smoothTint);
  g = (int)(g * (1.0f - smoothTint) + tG * smoothTint);
  b = (int)(b * (1.0f - smoothTint) + tB * smoothTint);
}

// ── Status → PC ───────────────────────────────────────────────────────────
void sendStatus() {
  uint8_t p[9];
  p[0] = 0xAA; p[1] = 0x55;
  p[2] = 0x01; p[3] = 4;
  int t = (int)(currentTemp + 0.5f);
  if (t < 0) t = 0; if (t > 125) t = 125;
  p[4] = (uint8_t)t;
  p[5] = (uint8_t)actualMode;
  p[6] = masterOverride ? 1 : 0;
  p[7] = thermalShutdown ? 1 : 0;
  uint8_t x = 0; for (int i = 2; i <= 7; i++) x ^= p[i];
  p[8] = x;
  Serial.write(p, 9);
}

// ── Command handler ───────────────────────────────────────────────────────
void processCommand(uint8_t type, uint8_t *payload, uint8_t plen) {
  switch (type) {
    case 0x01: if (plen >= 1) masterOverride = payload[0] != 0; break;
    case 0x02: if (plen >= 1 && payload[0] <= 4) forcedMode = (SystemMode)payload[0]; break;
    case 0x03: if (plen >= 3) { solidR = payload[0]; solidG = payload[1]; solidB = payload[2]; } break;
    case 0x04: if (plen >= 1) masterBrightness = payload[0]; break;
    case 0x10: if (plen >= 1 && payload[0] == 1) osFactoryReset(); break;   // [V6] recovery: reset web settings
  }
}

// ── Audio packet handler ──────────────────────────────────────────────────
void processAudioPacket(uint8_t *buf) {
  uint8_t x = 0;
  for (int i = 2; i < 21; i++) x ^= buf[i];
  if (x != buf[21]) return;

  for (int i = 0; i < 8; i++) L_bands[i] = buf[2 + i];
  for (int i = 0; i < 8; i++) R_bands[i] = buf[10 + i];
  currentFlags        = buf[18];
  systemVolume        = buf[20];
  lastAudioPacketTime = millis();

  for (int b = 0; b < 8; b++) {
    float tL = L_bands[b], tR = R_bands[b];
    if (tL > smoothL[b]) smoothL[b] = tL; else smoothL[b] = smoothL[b]*0.90f + tL*0.10f;
    if (tR > smoothR[b]) smoothR[b] = tR; else smoothR[b] = smoothR[b]*0.90f + tR*0.10f;
  }

  updateDominantTint();

  if (!(currentFlags & 8) && (currentFlags & 1)) {
    int maxB = 0; uint8_t maxV = 0;
    for (int b = 0; b < 8; b++) {
      if (L_bands[b] > maxV) { maxV = L_bands[b]; maxB = b; }
      if (R_bands[b] > maxV) { maxV = R_bands[b]; maxB = b; }
    }
    if (maxB <= 2)      triggerPulse(255, 0, 0, maxV / 255.0f);
    else if (maxB <= 5) triggerPulse(0, 255, 0, maxV / 255.0f);
    else                triggerPulse(0, 0, 255, maxV / 255.0f);
  }
  if (currentFlags & 2) triggerPulse(255, 255, 255, 1.0f);
}

// ── Serial multiplexer (audio + commands, no starvation) ─────────────────
void handleSerial() {
  int safety = 128;
  while (safety-- > 0) {
    int avail = Serial.available();
    if (avail <= 0) return;
    uint8_t b0 = Serial.peek();

    if (b0 == 0xBB) {
      if (avail < 22) return;
      uint8_t buf[22];
      for (int i = 0; i < 22; i++) buf[i] = Serial.read();
      if (buf[1] == 0x44) processAudioPacket(buf);
    }
    else if (b0 == 0xCC) {
      if (avail < 5) return;
      uint8_t hdr[4];
      for (int i = 0; i < 4; i++) hdr[i] = Serial.read();
      if (hdr[1] != 0xDD) continue;
      uint8_t type = hdr[2];
      uint8_t plen = hdr[3];
      if (plen > 16) continue;
      unsigned long t0 = millis();
      // 30 ms max wait — enough for 16 bytes at 115200
      while (Serial.available() < plen + 1 && millis() - t0 < 30) delay(1);
      if (Serial.available() < plen + 1) return;
      uint8_t payload[16];
      for (int i = 0; i < plen; i++) payload[i] = Serial.read();
      uint8_t xb = Serial.read();
      uint8_t x = type ^ plen;
      for (int i = 0; i < plen; i++) x ^= payload[i];
      if (x == xb) processCommand(type, payload, plen);
    }
    else {
      Serial.read();
    }
  }
}

// ── Drawing ───────────────────────────────────────────────────────────────
void allOff() {
  strip.setBrightness(255);
  strip.clear(); strip.show();
  delay(20);
}

void drawSolid() {
  strip.setBrightness(masterBrightness);
  for (int i = 0; i < NUM_LEDS; i++) strip.setPixelColor(i, strip.Color(solidR, solidG, solidB));
  strip.show();
  delay(20);
}

void drawIdleComet() {
  strip.setBrightness(255);
  glowPos -= glowVel;
  if (glowPos < 0) glowPos += NUM_LEDS;
  phase += 0.03f;
  float breathe = 0.90f + 0.10f * sinf(phase);
  for (int i = 0; i < NUM_LEDS; i++) {
    float d = (float)i - glowPos;
    while (d >  NUM_LEDS / 2.0f) d -= NUM_LEDS;
    while (d < -NUM_LEDS / 2.0f) d += NUM_LEDS;
    float g = (d <= 0.0f) ? expf(d / 14.0f) : expf(-(d * d) / 3.0f);
    g *= breathe;
    strip.setPixelColor(i, strip.Color((int)(255.0f*g), (int)(140.0f*g), (int)(40.0f*g)));
  }
  strip.show();
  delay(20);
}

void drawMusic() {
  // Overall brightness = system volume, then scaled by master brightness.
  uint32_t vb = (uint32_t)systemVolume * 255UL / 100UL;
  if (vb < 40UL) vb = 40UL;
  vb = vb * masterBrightness / 255UL;
  if (vb > 255UL) vb = 255UL;
  strip.setBrightness((uint8_t)vb);

  if (systemVolume <= 1 || (currentFlags & 8)) { allOff(); return; }
  strip.clear();

  // 1. Spectrum (75 % cap) with dominant tint
  for (int i = 0; i < 17; i++) {
    int b = leftBandMap[i];
    int val = (int)((smoothL[b] / 255.0f) * OTHER_MAX);
    int r, g, bb;
    getSpectrumColor(b, val, r, g, bb);
    applyTint(r, g, bb, val);
    strip.setPixelColor(leftSideLEDs[i], strip.Color(r, g, bb));
  }
  for (int i = 0; i < 18; i++) {
    int b = rightBandMap[i];
    int val = (int)((smoothR[b] / 255.0f) * OTHER_MAX);
    int r, g, bb;
    getSpectrumColor(b, val, r, g, bb);
    applyTint(r, g, bb, val);
    strip.setPixelColor(rightSideLEDs[i], strip.Color(r, g, bb));
  }

  // 2. Button panel — red from bass, tinted, 75 %
  uint8_t bassIntensity = max(L_bands[0], R_bands[0]);
  int btnRed = (int)((bassIntensity / 255.0f) * OTHER_MAX);
  int br = btnRed, bg = 0, bbb = 0;
  applyTint(br, bg, bbb, btnRed);
  for (int i = 0; i < 6; i++)
    strip.setPixelColor(buttonPanelLEDs[i], strip.Color(br, bg, bbb));

  // 3. Beat streaks (100 % — overpower spectrum)
  for (int i = 0; i < NUM_LEDS; i++) {
    int d = ledDist[i];
    float rS = 0, gS = 0, bS = 0;
    for (int p = 0; p < MAX_PULSES; p++) {
      if (pulses[p].active) {
        float dist = fabsf(pulses[p].pos - (float)d);
        float glow = expf(-dist * dist * 0.8f);
        rS += pulses[p].r * pulses[p].intensity * glow;
        gS += pulses[p].g * pulses[p].intensity * glow;
        bS += pulses[p].b * pulses[p].intensity * glow;
      }
    }
    if (rS > 5 || gS > 5 || bS > 5) {
      uint32_t cc = strip.getPixelColor(i);
      int cr = (cc>>16)&0xFF, cg = (cc>>8)&0xFF, cb = cc&0xFF;
      strip.setPixelColor(i, strip.Color(
        max(cr, min(BEAT_MAX, (int)rS)),
        max(cg, min(BEAT_MAX, (int)gS)),
        max(cb, min(BEAT_MAX, (int)bS))));
    }
  }
  strip.setPixelColor(41, strip.getPixelColor(0));
  strip.show();

  // 4. Advance pulses
  for (int p = 0; p < MAX_PULSES; p++) {
    if (pulses[p].active) {
      pulses[p].pos += 0.45f;
      if      (pulses[p].pos < 14.0f) pulses[p].intensity *= 0.98f;
      else if (pulses[p].pos < 20.0f) { /* hold on back panel */ }
      else                            pulses[p].intensity *= 0.85f;
      if (pulses[p].pos > 22.0f || pulses[p].intensity < 0.05f) pulses[p].active = false;
    }
  }
  delay(5);
}

// ── Passthrough helpers ───────────────────────────────────────────────────
void enterPassthrough() {
  strip.clear(); strip.show();
  gpio_matrix_in (SIGNAL_IN_PIN, BYPASS_SIGNAL_IDX, 0);
  gpio_matrix_out(LED_OUT_PIN,   BYPASS_SIGNAL_IDX, 0, 0);
  hardwareBypassActive = true;
}

void exitPassthrough() {
  gpio_matrix_out(LED_OUT_PIN, RMT_SIG_OUT0_IDX, 0, 0);
  delayMicroseconds(300);
  strip.clear(); strip.show();
  hardwareBypassActive = false;
}

// ── Setup / loop ──────────────────────────────────────────────────────────
void setup() {
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  Serial.setRxBufferSize(1024);                   // [V6] headroom while the web task writes flash
#endif
  Serial.begin(115200);
  delay(1000);
  while (Serial.available() > 0) Serial.read();   // flush boot garbage

  strip.begin();
  strip.setBrightness(255);
  strip.clear(); strip.show();

  pinMode(SIGNAL_IN_PIN, INPUT_PULLDOWN);
  gpio_pulldown_en((gpio_num_t)SIGNAL_IN_PIN);

  for (int i = 0; i < MAX_PULSES; i++) pulses[i].active = false;

  rawTemp = temperatureRead();
  currentTemp = rawTemp;

  osBegin();                                      // [V6] start the web desktop (own task)
}

void loop() {
  unsigned long now = millis();

  // 1. Serial (audio + commands) first
  handleSerial();
  now = millis();   // [V6] FIX: packets are time-stamped inside handleSerial(); a stale 'now' made (now - lastAudioPacketTime)
                    //      wrap to ~4 billion = "no audio for 2 s" -> random idle-animation frames during music

  // 2. Thermal — raw for safety thresholds, smoothed for display
  rawTemp = temperatureRead();
  currentTemp += (rawTemp - currentTemp) * 0.15f;
  if (rawTemp >= osThrotT) thermalShutdown = true;                 // [V6] limits now adjustable (defaults 60 / 50)
  if (thermalShutdown && rawTemp <= osSafeT) thermalShutdown = false;

  // 3. Status back to GUI at 4 Hz
  if (now - lastStatusTime >= STATUS_INTERVAL) {
    lastStatusTime = now;
    sendStatus();
  }

  // 4. Thermal hard-stop
  if (thermalShutdown || osTestActive()) {        // [V6] lockdown: 3 red blinks on every LED until safe temp
    if (thermalShutdown) actualMode = MODE_OFF;
    if (hardwareBypassActive) exitPassthrough();
    drawLockdown(); return;
  }

  // 5. Decide effective mode
  SystemMode eff = MODE_IDLE;
  bool allowBypass = false;

  if (masterOverride) {
    eff = forcedMode;
    if (eff == MODE_PASSTHROUGH) allowBypass = true;
  } else {
    allowBypass = true;
    if ((int32_t)(now - lastAudioPacketTime) < 2000) eff = MODE_MUSIC;   // [V6] signed compare (wrap-safe)
    else                                             eff = MODE_IDLE;
  }

  // 6. Hardware passthrough
  if (allowBypass) {
    if (digitalRead(SIGNAL_IN_PIN) == HIGH) {
      lastSignalTime = now;
      if (!hardwareBypassActive) enterPassthrough();
      actualMode = MODE_PASSTHROUGH;
      delay(1);                                   // [V6] yield (lets the web task run, runs cooler)
      return;
    }
    if (hardwareBypassActive && (now - lastSignalTime > SIGNAL_TIMEOUT)) {
      exitPassthrough();
    }
  } else if (hardwareBypassActive) {
    exitPassthrough();
  }

  if (hardwareBypassActive) { delay(1); return; }   // [V6] yield

  // 8. Dispatch
  actualMode = eff;
  switch (eff) {
    case MODE_OFF:      allOff();        break;
    case MODE_SOLID:    drawSolid();     break;
    case MODE_PASSTHROUGH:
    case MODE_IDLE:     drawIdleComet(); break;
    case MODE_MUSIC:
      if ((int32_t)(now - lastAudioPacketTime) < 2000) drawMusic();         // [V6] signed compare (wrap-safe)
      else                                             drawIdleComet();
      break;
  }
}