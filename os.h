// ============================================================================
//  ContinuumOS — web desktop that runs NEXT TO the V5 core (own FreeRTOS task).
//  Nothing in here touches the USB serial protocol.
// ============================================================================
#pragma once
#include <WiFi.h>
#include <WebServer.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <ESPmDNS.h>
#include <WiFiUdp.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include "lwip/sockets.h"
#include <sys/time.h>
#include <vector>
#include "mbedtls/sha256.h"
#include "webui.h"

#ifndef ENABLE_BLE
#define ENABLE_BLE 1          // set to 0 if your core version fails to compile the BLE part
#endif
#if ENABLE_BLE
#include <BLEDevice.h>
#include <BLEScan.h>
#include <BLEAdvertisedDevice.h>
#endif

#define OS_VERSION   "6.0"
#define DEFAULT_PW   "continuum"
#define TRASHMAP     "/.sys/trash.map"
#define DESKFILE     "/.sys/desktop.json"

// ── thermal limits (defaults = your V5 values; changeable from Settings) ────
float osWarnT  = 55.0f;
float osThrotT = MAX_TEMP_C;      // lockdown at/above this
float osSafeT  = RESUME_TEMP_C;   // resume at/below this
static uint32_t osTestUntil = 0, osLockEvents = 0;
static bool osTestActive() { return osTestUntil && (int32_t)(osTestUntil - millis()) > 0; }

// ── chip pin map ────────────────────────────────────────────────────────────
#if defined(CONFIG_IDF_TARGET_ESP32C3)
  #define CHIP_NAME "ESP32-C3"
  static int pinClass(int n) { if (n >= 12 && n <= 17) return 2; if (n == 18 || n == 19) return 2; if (n == 2 || n == 8 || n == 9) return 1; return 0; }
  static const char* pinNote(int n) { if (n >= 12 && n <= 17) return "FLASH"; if (n == 18 || n == 19) return "USB"; if (n == 2 || n == 8 || n == 9) return "STRAP"; return ""; }
#elif defined(CONFIG_IDF_TARGET_ESP32S3)
  #define CHIP_NAME "ESP32-S3"
  static int pinClass(int n) { if (n >= 26 && n <= 37) return 2; if (n == 19 || n == 20) return 2; if (n == 0 || n == 3 || n == 45 || n == 46) return 1; return 0; }
  static const char* pinNote(int n) { if (n >= 26 && n <= 37) return "FLASH/PSRAM"; if (n == 19 || n == 20) return "USB"; if (n == 0 || n == 3 || n == 45 || n == 46) return "STRAP"; return ""; }
#else
  #define CHIP_NAME "ESP32"
  static int pinClass(int n) { if (n >= 6 && n <= 11) return 2; if (n == 0 || n == 2 || n == 12 || n == 15) return 1; return 0; }
  static const char* pinNote(int n) { if (n >= 6 && n <= 11) return "FLASH"; if (n == 0 || n == 2 || n == 12 || n == 15) return "STRAP"; return ""; }
#endif
static uint8_t userPinMode[64] = {0};     // 0 untouched, 1 in, 2 out, 3 in+pullup, 4 in+pulldown
static const char* pinRole(int n) {
  if (n == LED_OUT_PIN) return "LED OUT";
  if (n == SIGNAL_IN_PIN) return "SIGNAL IN";
  return pinNote(n);
}
static bool pinLocked(int n) { return n == LED_OUT_PIN || n == SIGNAL_IN_PIN || pinClass(n) == 2 || !GPIO_IS_VALID_GPIO(n); }

// ── state ───────────────────────────────────────────────────────────────────
static Preferences prefs;
static WebServer server(80);
static String hostName = "continuum", staSsid, staPass, apSsid, apPass;
static bool apAlways = true, staEnabled = true, btEnabled = false, fsOk = false, natEnabled = true, natRunning = false, apAlt = false;
static String tokens[4]; static uint8_t tokIdx = 0;
static uint8_t failCount = 0; static uint32_t lockUntil = 0, staBeginMs = 0, restartAt = 0;
static bool lastLockSeen = false, wasConn = false;

// ── small helpers ───────────────────────────────────────────────────────────
static String jesc(const String& s) {
  String o; o.reserve(s.length() + 8);
  for (unsigned i = 0; i < s.length(); i++) {
    char c = s[i];
    if (c == '"') o += "\\\""; else if (c == '\\') o += "\\\\";
    else if (c == '\n') o += "\\n"; else if (c == '\r') o += "\\r"; else if (c == '\t') o += "\\t";
    else if ((uint8_t)c < 32) o += ' '; else o += c;
  }
  return o;
}
static void sendJson(const String& s, int code = 200) { server.sendHeader("Cache-Control", "no-store"); server.send(code, "application/json", s); }
static void sendErr(const char* m, int code = 400) { sendJson(String("{\"err\":\"") + m + "\"}", code); }
static void sendOk() { sendJson("{\"ok\":true}"); }

static String joinPath(const String& d, const String& n) { return d == "/" ? "/" + n : d + "/" + n; }
static String baseName(const String& p) { int i = p.lastIndexOf('/'); return i >= 0 ? p.substring(i + 1) : p; }
static String parentOf(const String& p) { int i = p.lastIndexOf('/'); return i <= 0 ? String("/") : p.substring(0, i); }

// canonical absolute user path, or "" when invalid (dot-names are reserved for the system)
static String normPath(String p) {
  p.trim();
  if (!p.length()) return "/";
  String segs[12]; int n = 0; int i = 0; int L = p.length();
  while (i < L) {
    while (i < L && p[i] == '/') i++;
    int j = i; while (j < L && p[j] != '/') j++;
    if (j > i) {
      String s = p.substring(i, j);
      if (s == ".") {}
      else if (s == "..") { if (n > 0) n--; }
      else {
        if (n >= 12 || s.length() > 31 || s[0] == '.') return String();
        for (unsigned k = 0; k < s.length(); k++) {
          char c = s[k];
          if (c < 32 || c == '\\' || c == ':' || c == '*' || c == '?' || c == '"' || c == '<' || c == '>' || c == '|') return String();
        }
        segs[n++] = s;
      }
    }
    i = j;
  }
  String out; for (int k = 0; k < n; k++) { out += "/"; out += segs[k]; }
  if (!out.length()) out = "/";
  if (out.length() > 60) return String();
  return out;
}
static String resolve(const String& cwd, const String& arg) {
  if (!arg.length()) return cwd;
  return normPath(arg[0] == '/' ? arg : joinPath(cwd, arg));
}

// ── filesystem helpers ──────────────────────────────────────────────────────
static bool fsExists(const String& p) { File f = LittleFS.open(p); bool ok = (bool)f; if (f) f.close(); return ok; }
static bool fsIsDir(const String& p) { File f = LittleFS.open(p); bool ok = f && f.isDirectory(); if (f) f.close(); return ok; }
static void mkParents(const String& p) {
  int i = 1;
  while ((i = p.indexOf('/', i)) > 0) { String d = p.substring(0, i); if (!fsExists(d)) LittleFS.mkdir(d); i++; }
}
static bool mkdirs(const String& p) { mkParents(p); if (fsIsDir(p)) return true; return LittleFS.mkdir(p); }
static String readAll(const char* path) { File f = LittleFS.open(path, "r"); if (!f) return String(); String s = f.readString(); f.close(); return s; }
static bool writeAll(const char* path, const String& s) {
  File f = LittleFS.open(path, "w"); if (!f) return false;
  size_t w = f.write((const uint8_t*)s.c_str(), s.length()); f.close(); return w == s.length();
}
static String childName(File& c) { String n = c.name(); int sl = n.lastIndexOf('/'); return sl >= 0 ? n.substring(sl + 1) : n; }
static std::vector<String> listNames(const String& p) {
  std::vector<String> v; File d = LittleFS.open(p);
  if (!d || !d.isDirectory()) { if (d) d.close(); return v; }
  for (File c = d.openNextFile(); c; c = d.openNextFile()) { v.push_back(childName(c)); c.close(); }
  d.close(); return v;
}
static bool rmRf(const String& p, int depth = 0) {
  if (depth > 8 || p == "/") return false;
  if (!fsIsDir(p)) return LittleFS.remove(p);
  std::vector<String> names = listNames(p);
  for (size_t i = 0; i < names.size(); i++) rmRf(joinPath(p, names[i]), depth + 1);
  return LittleFS.rmdir(p);
}
static bool copyRec(const String& src, const String& dst, int depth = 0) {
  if (depth > 8) return false;
  if (fsIsDir(src)) {
    if (dst == src || dst.startsWith(src + "/")) return false;
    if (!mkdirs(dst)) return false;
    std::vector<String> names = listNames(src);
    for (size_t i = 0; i < names.size(); i++) if (!copyRec(joinPath(src, names[i]), joinPath(dst, names[i]), depth + 1)) return false;
    return true;
  }
  File a = LittleFS.open(src, "r"); if (!a) return false;
  mkParents(dst);
  File b = LittleFS.open(dst, "w"); if (!b) { a.close(); return false; }
  uint8_t buf[512]; bool ok = true;
  while (a.available()) { int n = a.read(buf, sizeof(buf)); if (n <= 0) break; if (b.write(buf, n) != (size_t)n) { ok = false; break; } }
  a.close(); b.close();
  if (!ok) LittleFS.remove(dst);
  return ok;
}
static void dirInfo(const String& p, uint32_t& bytes, uint32_t& files, uint32_t& dirs, int depth = 0) {
  if (depth > 8) return;
  if (!fsIsDir(p)) { File f = LittleFS.open(p, "r"); if (f) { bytes += f.size(); files++; f.close(); } return; }
  std::vector<String> names = listNames(p);
  for (size_t i = 0; i < names.size(); i++) {
    String c = joinPath(p, names[i]);
    if (fsIsDir(c)) { dirs++; dirInfo(c, bytes, files, dirs, depth + 1); } else dirInfo(c, bytes, files, dirs, depth + 1);
  }
}
static String uniqueName(const String& dir, const String& name) {
  if (!fsExists(joinPath(dir, name))) return name;
  int dot = name.lastIndexOf('.');
  String stem = dot > 0 ? name.substring(0, dot) : name, ext = dot > 0 ? name.substring(dot) : String("");
  if (stem.length() > 18) stem = stem.substring(0, 18);
  for (int i = 2; i < 100; i++) { String c = stem + " (" + String(i) + ")" + ext; if (!fsExists(joinPath(dir, c))) return c; }
  return name;
}
static String lsJson(const String& p) {
  File d = LittleFS.open(p); if (!d || !d.isDirectory()) { if (d) d.close(); return String(); }
  String o = "["; bool first = true;
  for (File f = d.openNextFile(); f; f = d.openNextFile()) {
    String n = childName(f);
    if (n.length() && n[0] != '.') {
      if (!first) o += ","; first = false;
      o += "{\"n\":\""; o += jesc(n); o += "\",\"d\":"; o += f.isDirectory() ? 1 : 0;
      o += ",\"s\":"; o += f.isDirectory() ? 0 : (unsigned long)f.size();
      o += ",\"m\":"; o += (unsigned long)f.getLastWrite(); o += "}";
    }
    f.close();
  }
  d.close(); o += "]"; return o;
}
static String mimeOf(String p) {
  p.toLowerCase();
  if (p.endsWith(".png")) return "image/png";
  if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
  if (p.endsWith(".gif")) return "image/gif";
  if (p.endsWith(".webp")) return "image/webp";
  if (p.endsWith(".svg")) return "image/svg+xml";
  if (p.endsWith(".ico")) return "image/x-icon";
  if (p.endsWith(".json")) return "application/json";
  if (p.endsWith(".mp3")) return "audio/mpeg";
  if (p.endsWith(".wav")) return "audio/wav";
  if (p.endsWith(".pdf")) return "application/pdf";
  if (p.endsWith(".txt") || p.endsWith(".md") || p.endsWith(".log") || p.endsWith(".csv") || p.endsWith(".ini") ||
      p.endsWith(".cfg") || p.endsWith(".html") || p.endsWith(".htm") || p.endsWith(".js") || p.endsWith(".css") ||
      p.endsWith(".c") || p.endsWith(".cpp") || p.endsWith(".h") || p.endsWith(".py") || p.endsWith(".sh")) return "text/plain";
  return "application/octet-stream";
}

// ── trash (with restore map) ────────────────────────────────────────────────
static String trashPut(const String& p) {
  String tn = uniqueName("/Trash", baseName(p)), dst = joinPath("/Trash", tn);
  if (!LittleFS.rename(p, dst)) return String();
  String m = readAll(TRASHMAP); m += tn + "\t" + p + "\n"; writeAll(TRASHMAP, m);
  return dst;
}
static String trashRestore(const String& tp) {
  String tn = baseName(tp), m = readAll(TRASHMAP), out, orig;
  int i = 0;
  while (i < (int)m.length()) {
    int e = m.indexOf('\n', i); if (e < 0) e = m.length();
    String line = m.substring(i, e); i = e + 1;
    int t = line.indexOf('\t');
    if (t > 0 && line.substring(0, t) == tn && !orig.length()) orig = line.substring(t + 1); else if (line.length()) out += line + "\n";
  }
  if (!orig.length()) orig = "/Desktop/" + tn;
  String dir = parentOf(orig);
  if (!fsIsDir(dir)) dir = "/Desktop";
  String nn = uniqueName(dir, baseName(orig)), dst = joinPath(dir, nn);
  if (!LittleFS.rename(tp, dst)) return String();
  writeAll(TRASHMAP, out);
  return dst;
}

// ── auth ────────────────────────────────────────────────────────────────────
static void pwHash(const String& pw, const uint8_t* salt, uint8_t* out) {
  mbedtls_sha256_context c; mbedtls_sha256_init(&c); mbedtls_sha256_starts(&c, 0);
  mbedtls_sha256_update(&c, salt, 8); mbedtls_sha256_update(&c, (const uint8_t*)pw.c_str(), pw.length());
  mbedtls_sha256_finish(&c, out); mbedtls_sha256_free(&c);
}
static bool pwIsDefault() { return prefs.getBytesLength("pwh") != 32; }
static bool pwCheck(const String& pw) {
  if (pwIsDefault()) return pw == DEFAULT_PW;
  uint8_t salt[8], want[32], got[32];
  prefs.getBytes("pws", salt, 8); prefs.getBytes("pwh", want, 32);
  pwHash(pw, salt, got);
  uint8_t d = 0; for (int i = 0; i < 32; i++) d |= want[i] ^ got[i];
  return d == 0;
}
static void pwSet(const String& pw) {
  uint8_t salt[8], h[32];
  for (int i = 0; i < 8; i++) salt[i] = (uint8_t)esp_random();
  pwHash(pw, salt, h); prefs.putBytes("pws", salt, 8); prefs.putBytes("pwh", h, 32);
}
static bool authed() {
  String t = server.arg("t"); if (t.length() < 16) return false;
  for (int i = 0; i < 4; i++) if (tokens[i] == t) return true;
  return false;
}
#define NEEDAUTH if (!authed()) { sendErr("auth", 401); return; }

// ── settings persistence ────────────────────────────────────────────────────
static void osLoad() {
  prefs.begin("cont", false);
  osWarnT = prefs.getFloat("warn", 55.0f); osThrotT = prefs.getFloat("thr", MAX_TEMP_C); osSafeT = prefs.getFloat("safe", RESUME_TEMP_C);
  hostName = prefs.getString("host", "continuum");
  staSsid = prefs.getString("ssid", ""); staPass = prefs.getString("pass", "");
  uint64_t m = ESP.getEfuseMac(); char b[8]; snprintf(b, sizeof(b), "%04X", (unsigned)((m >> 32) & 0xFFFF));
  apSsid = prefs.getString("apssid", String("Continuum-") + b); apPass = prefs.getString("appass", DEFAULT_PW);
  apAlways = prefs.getBool("apall", true); natEnabled = prefs.getBool("nat", true); apAlt = prefs.getBool("apalt", false); staEnabled = prefs.getBool("sta", true); btEnabled = prefs.getBool("bt", false);
}
static void osFactoryReset() { prefs.clear(); delay(50); ESP.restart(); }

// ── Wi-Fi ───────────────────────────────────────────────────────────────────
static void natApply();
// Hotspot network: fixed at AP start (192.168.4.x, or 192.168.50.x if your router already uses 192.168.4.x).
// The DHCP server hands out the ESP32 itself as DNS -> answered by the DNS forwarder below, so it keeps working
// whatever order things connect in and whatever your router's DNS is.
static void startAP() {
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  IPAddress me = apAlt ? IPAddress(192, 168, 50, 1) : IPAddress(192, 168, 4, 1);
  WiFi.softAPConfig(me, me, IPAddress(255, 255, 255, 0), IPAddress(me[0], me[1], me[2], 2), me);
#endif
  WiFi.softAP(apSsid.c_str(), apPass.c_str(), 1, 0, 4); natRunning = false;
}
static void wifiApply() {
  WiFi.persistent(false);
  WiFi.setHostname(hostName.c_str());
  WiFi.mode(WIFI_AP_STA);
  WiFi.setTxPower(WIFI_POWER_11dBm);
  WiFi.setAutoReconnect(true);
  bool wantSta = staEnabled && staSsid.length();
  if (apAlways || !wantSta) startAP(); else WiFi.softAPdisconnect(false);
  if (wantSta) { WiFi.begin(staSsid.c_str(), staPass.c_str()); staBeginMs = millis(); }
}

// ── DNS forwarder for hotspot clients (UDP/53 -> your router's DNS, with a public fallback) ──────────────
static WiFiUDP dnsSrv, dnsUp; static bool dnsOn = false; static uint32_t dnsQ = 0, dnsA = 0;
struct DnsPend { bool used; uint32_t ip; uint16_t port, qid, nid; uint32_t t; uint8_t tries; uint16_t len; uint8_t q[256]; };
static DnsPend dpend[8];
static IPAddress dnsUpstream(int which) {
  IPAddress d = WiFi.dnsIP(which);
  if ((uint32_t)d == 0 || (which == 1 && (uint32_t)d == (uint32_t)WiFi.dnsIP(0))) d = which == 0 ? IPAddress(1, 1, 1, 1) : IPAddress(8, 8, 8, 8);
  return d;
}
static bool onHotspotNet(const IPAddress& ip) { IPAddress me = WiFi.softAPIP(); return ip[0] == me[0] && ip[1] == me[1] && ip[2] == me[2]; }
static void dnsStart() { if (dnsOn) return; dnsSrv.begin(53); dnsUp.begin(53053); dnsOn = true; }
static void dnsSend(DnsPend& p, int which) {
  uint8_t b[256]; memcpy(b, p.q, p.len); b[0] = p.nid >> 8; b[1] = p.nid & 255;
  dnsUp.beginPacket(dnsUpstream(which), 53); dnsUp.write(b, p.len); dnsUp.endPacket();
}
static void dnsTick() {
  if (!dnsOn) return; uint32_t now = millis();
  for (int g = 0; g < 8; g++) {                                   // queries from hotspot clients
    int n = dnsSrv.parsePacket(); if (n <= 0) break;
    IPAddress rip = dnsSrv.remoteIP(); uint16_t rp = dnsSrv.remotePort();
    if (n > 256 || n < 12 || !onHotspotNet(rip)) { dnsSrv.flush(); continue; }
    uint8_t buf[256]; dnsSrv.read(buf, n);
    int slot = 0; for (int i = 0; i < 8; i++) { if (!dpend[i].used) { slot = i; break; } if (dpend[i].t < dpend[slot].t) slot = i; }
    DnsPend& p = dpend[slot]; p.used = true; p.ip = (uint32_t)rip; p.port = rp; p.qid = (buf[0] << 8) | buf[1]; p.nid = esp_random() & 0xFFFF; p.t = now; p.tries = 0; p.len = n; memcpy(p.q, buf, n);
    dnsSend(p, 0); dnsQ++;
  }
  for (int g = 0; g < 8; g++) {                                   // answers from upstream
    int n = dnsUp.parsePacket(); if (n <= 0) break;
    uint8_t rb[512]; int r = dnsUp.read(rb, n > 512 ? 512 : n); if (r < 12) continue;
    uint16_t nid = (rb[0] << 8) | rb[1];
    for (int i = 0; i < 8; i++) if (dpend[i].used && dpend[i].nid == nid) {
      rb[0] = dpend[i].qid >> 8; rb[1] = dpend[i].qid & 255;
      dnsSrv.beginPacket(IPAddress(dpend[i].ip), dpend[i].port); dnsSrv.write(rb, r); dnsSrv.endPacket();
      dpend[i].used = false; dnsA++; break;
    }
  }
  for (int i = 0; i < 8; i++) if (dpend[i].used) {                // retry once on the fallback server, then give up
    uint32_t age = now - dpend[i].t;
    if (dpend[i].tries == 0 && age > 700) { dpend[i].tries = 1; dnsSend(dpend[i], 1); }
    else if (age > 4000) dpend[i].used = false;
  }
}

// Internet sharing: a laptop on the ESP32 hotspot gets internet through the ESP32's own Wi-Fi uplink (NAT)
static void natApply() {
  bool want = natEnabled && !thermalShutdown && WiFi.status() == WL_CONNECTED && (WiFi.getMode() & WIFI_AP);
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  if (want) {
    IPAddress sip = WiFi.localIP();
    bool clash = sip[0] == 192 && sip[1] == 168 && sip[2] == (apAlt ? 50 : 4);        // router already uses the hotspot subnet
    if (clash) { apAlt = !apAlt; prefs.putBool("apalt", apAlt); startAP(); }          // move the hotspot (rare, one-time)
    WiFi.AP.enableNAPT(true); natRunning = true;
    WiFi.setSleep(false);                                                            // modem sleep drops forwarded packets
  } else {
    if (natRunning) { WiFi.AP.enableNAPT(false); natRunning = false; }
    WiFi.setSleep(true);
  }
#else
  natRunning = false;
#endif
}
static void mdnsRestart() { MDNS.end(); if (MDNS.begin(hostName.c_str())) MDNS.addService("http", "tcp", 80); }

// ── Bluetooth (BLE scan + discoverable) ─────────────────────────────────────
#if ENABLE_BLE
static volatile int btState = 0; static String btList = "[]"; static bool btInit = false;
template<class R> static int bleCount(R& r) { return r.getCount(); }
template<class R> static int bleCount(R* r) { return r->getCount(); }
template<class R> static BLEAdvertisedDevice bleDev(R& r, int i) { return r.getDevice(i); }
template<class R> static BLEAdvertisedDevice bleDev(R* r, int i) { return r->getDevice(i); }
static void bleBegin() {
  if (btInit) return;
  BLEDevice::init(hostName.c_str());
  BLEAdvertising* a = BLEDevice::getAdvertising(); a->setScanResponse(true);
  BLEDevice::startAdvertising(); btInit = true;
}
static void bleEnd() { if (!btInit) return; BLEDevice::deinit(true); btInit = false; }
static void btScanTask(void*) {
  btState = 1;
  if (btInit) {
    BLEScan* s = BLEDevice::getScan(); s->setActiveScan(true); s->setInterval(100); s->setWindow(99);
    auto res = s->start(5, false);
    int n = bleCount(res); String o = "[";
    for (int i = 0; i < n && i < 40; i++) {
      BLEAdvertisedDevice d = bleDev(res, i);
      String nm = d.haveName() ? String(d.getName().c_str()) : String("");
      if (i) o += ",";
      o += "{\"n\":\""; o += jesc(nm); o += "\",\"a\":\""; o += String(d.getAddress().toString().c_str());
      o += "\",\"r\":"; o += d.getRSSI(); o += "}";
    }
    o += "]"; btList = o; s->clearResults();
  }
  btState = 0; vTaskDelete(NULL);
}
#endif

// ── Thermal lockdown display: 3 red blinks on every LED, then a pause ──────
static void drawLockdown() {
  uint32_t ph = millis() % 2200;
  bool on = (ph < 200) || (ph >= 400 && ph < 600) || (ph >= 800 && ph < 1000);
  strip.setBrightness(200);
  if (on) { for (int i = 0; i < NUM_LEDS; i++) strip.setPixelColor(i, strip.Color(255, 0, 0)); }
  else strip.clear();
  strip.show();
  delay(20);
}

// ============================================================================
//  HTTP handlers
// ============================================================================
static const WebAsset* findAsset(const String& n) { for (int i = 0; i < WEB_ASSET_COUNT; i++) if (n == WEB_ASSETS[i].name) return &WEB_ASSETS[i]; return nullptr; }
static void sendAsset(const String& name, const char* ctype) {
  const WebAsset* a = findAsset(name); if (!a) { server.send(404, "text/plain", "missing"); return; }
  server.sendHeader("Cache-Control", "no-cache"); server.sendHeader("Content-Encoding", "gzip");
  server.send_P(200, ctype, (const char*)a->data, a->len);
}
static void hRoot() { sendAsset("index", "text/html"); }
static void hSdk()  { sendAsset("sdk", "text/javascript"); }
static String appMime(String p) {
  p.toLowerCase();
  if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html; charset=utf-8";
  if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript"; if (p.endsWith(".css")) return "text/css"; if (p.endsWith(".json")) return "application/json";
  if (p.endsWith(".svg")) return "image/svg+xml"; if (p.endsWith(".png")) return "image/png"; if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
  if (p.endsWith(".gif")) return "image/gif"; if (p.endsWith(".webp")) return "image/webp"; if (p.endsWith(".ico")) return "image/x-icon";
  if (p.endsWith(".txt") || p.endsWith(".md")) return "text/plain; charset=utf-8"; if (p.endsWith(".wasm")) return "application/wasm";
  if (p.endsWith(".mp3")) return "audio/mpeg"; if (p.endsWith(".wav")) return "audio/wav"; if (p.endsWith(".mp4")) return "video/mp4"; if (p.endsWith(".woff2")) return "font/woff2";
  return "application/octet-stream";
}
// per-app access tokens: they only open that app's own files (a leaked one cannot touch the API)
static String appTok[16], appTokApp[16]; static uint8_t appTokIdx = 0;
static void hAppToken() {
  NEEDAUTH
  String a = server.arg("app"); String p = normPath("/Apps/" + a);
  if (!a.length() || a.indexOf('/') >= 0 || !p.length() || !fsIsDir(p)) { sendErr("no such app"); return; }
  uint32_t r[3]; for (int i = 0; i < 3; i++) r[i] = esp_random();
  char buf[28]; snprintf(buf, sizeof(buf), "%08x%08x%08x", (unsigned)r[0], (unsigned)r[1], (unsigned)r[2]);
  appTok[appTokIdx & 15] = String(buf); appTokApp[appTokIdx & 15] = a; appTokIdx++;
  sendJson(String("{\"t\":\"") + buf + "\"}");
}
static void hNotFound() {
  String u = server.uri();
  if (u.startsWith("/apps/") && u.endsWith(".js")) {                 // built-in app files, loaded on first use
    String id = u.substring(6, u.length() - 3); bool ok = id.length() > 0 && id.length() < 20;
    for (unsigned i = 0; i < id.length() && ok; i++) { char c = id[i]; if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_')) ok = false; }
    if (ok) { sendAsset("app_" + id, "text/javascript"); return; }
  }
  if (u.startsWith("/a/")) {                                          // user apps: /a/<apptoken>/<appname>/<file>
    int s1 = u.indexOf('/', 3), s2 = s1 < 0 ? -1 : u.indexOf('/', s1 + 1);
    String tok = s1 < 0 ? String("") : u.substring(3, s1), name = s1 < 0 ? String("") : u.substring(s1 + 1, s2 < 0 ? u.length() : s2);
    bool ok = tok.length() >= 16; if (ok) { ok = false; for (int i = 0; i < 16; i++) if (appTok[i] == tok && appTokApp[i] == name) ok = true; }
    if (!ok) { server.send(401, "text/plain", "app session expired - reopen the app"); return; }
    String p = normPath("/Apps/" + u.substring(s1 + 1)); String own = "/Apps/" + name;
    if (!p.length() || !(p == own || p.startsWith(own + "/"))) { server.send(404, "text/plain", "not found"); return; }   // token only opens ITS app
    if (fsIsDir(p)) p = joinPath(p, "index.html");
    File f = LittleFS.open(p, "r"); if (!f || f.isDirectory()) { if (f) f.close(); server.send(404, "text/plain", "not found"); return; }
    server.sendHeader("Content-Security-Policy", "sandbox allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-pointer-lock");
    server.sendHeader("X-Content-Type-Options", "nosniff"); server.sendHeader("Cache-Control", "no-store");
    server.streamFile(f, appMime(p)); f.close(); return;
  }
  if (u.startsWith("/api/")) { sendErr("not found", 404); return; }
  server.sendHeader("Location", "/"); server.send(302, "text/plain", "");
}

static void hLogin() {
  if ((int32_t)(lockUntil - millis()) > 0 && lockUntil) { sendErr("locked", 429); return; }
  if (!pwCheck(server.arg("pw"))) {
    if (++failCount >= 5) { failCount = 0; lockUntil = millis() + 30000; }
    delay(600); sendErr("bad password", 403); return;
  }
  failCount = 0;
  uint32_t r[4]; for (int i = 0; i < 4; i++) r[i] = esp_random();
  char buf[40]; snprintf(buf, sizeof(buf), "%08x%08x%08x%08x", (unsigned)r[0], (unsigned)r[1], (unsigned)r[2], (unsigned)r[3]);
  tokens[tokIdx++ & 3] = String(buf);
  long ts = server.arg("ts").toInt();
  if (ts > 1700000000L) { struct timeval tv; tv.tv_sec = ts; tv.tv_usec = 0; settimeofday(&tv, NULL); }
  sendJson(String("{\"ok\":true,\"t\":\"") + buf + "\",\"def\":" + (pwIsDefault() ? "1" : "0") + "}");
}

static void hStatus() {
  NEEDAUTH
  uint32_t now = millis();
  bool sta = WiFi.status() == WL_CONNECTED;
  String o; o.reserve(1100);
  o += "{\"up\":"; o += (unsigned long)(now / 1000);
  o += ",\"temp\":"; o += String(currentTemp, 1);
  o += ",\"raw\":"; o += String(rawTemp, 1);
  o += ",\"mode\":"; o += (int)actualMode;
  o += ",\"ov\":"; o += masterOverride ? 1 : 0;
  o += ",\"fm\":"; o += (int)forcedMode;
  o += ",\"lock\":"; o += thermalShutdown ? 1 : 0;
  o += ",\"test\":"; o += osTestActive() ? 1 : 0;
  o += ",\"ev\":"; o += (unsigned long)osLockEvents;
  o += ",\"tw\":"; o += String(osWarnT, 0); o += ",\"tt\":"; o += String(osThrotT, 0); o += ",\"ts\":"; o += String(osSafeT, 0);
  o += ",\"br\":"; o += (int)masterBrightness;
  o += ",\"rgb\":["; o += (int)solidR; o += ","; o += (int)solidG; o += ","; o += (int)solidB; o += "]";
  o += ",\"vol\":"; o += (int)systemVolume;
  o += ",\"audio\":"; o += (lastAudioPacketTime && now - lastAudioPacketTime < 2000) ? 1 : 0;
  o += ",\"fl\":"; o += (int)currentFlags;
  o += ",\"bands\":[";
  for (int i = 0; i < 8; i++) { if (i) o += ","; o += (int)L_bands[i]; }
  for (int i = 0; i < 8; i++) { o += ","; o += (int)R_bands[i]; }
  o += "],\"heap\":"; o += (unsigned long)ESP.getFreeHeap();
  o += ",\"heapmin\":"; o += (unsigned long)ESP.getMinFreeHeap();
  o += ",\"fst\":"; o += (unsigned long)LittleFS.totalBytes();
  o += ",\"fsu\":"; o += (unsigned long)LittleFS.usedBytes();
  o += ",\"host\":\""; o += jesc(hostName);
  o += "\",\"chip\":\"" CHIP_NAME "\",\"ver\":\"" OS_VERSION "\",\"mhz\":"; o += (int)ESP.getCpuFreqMHz();
  o += ",\"wifi\":{\"sta\":"; o += sta ? 1 : 0;
  o += ",\"en\":"; o += staEnabled ? 1 : 0;
  o += ",\"ssid\":\""; o += jesc(sta ? WiFi.SSID() : staSsid);
  o += "\",\"ip\":\""; o += sta ? WiFi.localIP().toString() : String("");
  o += "\",\"rssi\":"; o += sta ? WiFi.RSSI() : 0;
  o += ",\"ap\":"; o += (WiFi.getMode() & WIFI_AP) ? 1 : 0;
  o += ",\"apall\":"; o += apAlways ? 1 : 0;
  o += ",\"apssid\":\""; o += jesc(apSsid);
  o += "\",\"apip\":\""; o += WiFi.softAPIP().toString();
  o += "\",\"cl\":"; o += (int)WiFi.softAPgetStationNum();
  o += ",\"nat\":"; o += natEnabled ? 1 : 0; o += ",\"natrun\":"; o += natRunning ? 1 : 0; o += "}";
#if ENABLE_BLE
  o += ",\"bt\":{\"on\":"; o += btEnabled ? 1 : 0; o += ",\"scan\":"; o += (int)btState; o += "}";
#else
  o += ",\"bt\":{\"on\":0,\"scan\":0,\"na\":1}";
#endif
  o += "}";
  sendJson(o);
}

// ── filesystem API ──────────────────────────────────────────────────────────
static void hLs() {
  NEEDAUTH
  String p = normPath(server.arg("p")); if (!p.length()) { sendErr("bad path"); return; }
  String j = lsJson(p); if (!j.length()) { sendErr("not a folder", 404); return; }
  sendJson("{\"p\":\"" + jesc(p) + "\",\"items\":" + j + "}");
}
static void hInfo() {
  NEEDAUTH
  String p = normPath(server.arg("p")); if (!p.length() || !fsExists(p)) { sendErr("not found", 404); return; }
  uint32_t b = 0, f = 0, d = 0; dirInfo(p, b, f, d);
  sendJson(String("{\"dir\":") + (fsIsDir(p) ? 1 : 0) + ",\"bytes\":" + b + ",\"files\":" + f + ",\"dirs\":" + d + "}");
}
static void hFs() {   // /api/fs?a=mkdir|touch|rename|copy|rm|trash|restore|emptytrash
  NEEDAUTH
  String a = server.arg("a"), p = normPath(server.arg("p")), to = server.arg("to");
  if (a == "emptytrash") {
    std::vector<String> n = listNames("/Trash"); for (size_t i = 0; i < n.size(); i++) rmRf(joinPath("/Trash", n[i]));
    writeAll(TRASHMAP, ""); sendOk(); return;
  }
  if (!p.length() || p == "/") { sendErr("bad path"); return; }
  if (a == "mkdir") { if (fsExists(p)) { sendErr("already exists"); return; } mkdirs(p) ? sendOk() : sendErr("cannot create (full?)"); return; }
  if (a == "touch") {
    if (fsExists(p)) { sendErr("already exists"); return; }
    mkParents(p); File f = LittleFS.open(p, "w"); if (!f) { sendErr("cannot create"); return; } f.close(); sendOk(); return;
  }
  if (!fsExists(p)) { sendErr("not found", 404); return; }
  if (a == "rm") { rmRf(p) ? sendOk() : sendErr("delete failed"); return; }
  if (a == "trash") {
    if (p.startsWith("/Trash")) { rmRf(p); sendOk(); return; }
    String d = trashPut(p); d.length() ? sendOk() : sendErr("trash failed"); return;
  }
  if (a == "restore") { String d = trashRestore(p); d.length() ? sendJson("{\"ok\":true,\"p\":\"" + jesc(d) + "\"}") : sendErr("restore failed"); return; }
  String t = normPath(to); if (!t.length()) { sendErr("bad destination"); return; }
  if (fsIsDir(t) && a != "rename") t = joinPath(t, baseName(p));       // copy into folder
  else if (fsIsDir(t) && a == "rename" && to.endsWith("/")) t = joinPath(t, baseName(p));
  if (t == p) { sendOk(); return; }
  if (fsIsDir(p) && (t == p || t.startsWith(p + "/"))) { sendErr("cannot move a folder into itself"); return; }
  if (fsExists(t)) { sendErr("destination exists"); return; }
  if (a == "rename") { mkParents(t); LittleFS.rename(p, t) ? sendOk() : sendErr("rename failed"); return; }
  if (a == "copy") { copyRec(p, t) ? sendOk() : sendErr("copy failed (full?)"); return; }
  sendErr("unknown action");
}
static void hRead() {
  NEEDAUTH
  String p = normPath(server.arg("p")); if (!p.length()) { sendErr("bad path"); return; }
  File f = LittleFS.open(p, "r"); if (!f || f.isDirectory()) { if (f) f.close(); sendErr("not found", 404); return; }
  String ct = mimeOf(p);
  if (server.hasArg("dl")) server.sendHeader("Content-Disposition", "attachment; filename=\"" + baseName(p) + "\"");
  server.sendHeader("X-Content-Type-Options", "nosniff"); server.sendHeader("Content-Security-Policy", "sandbox");
  server.streamFile(f, ct); f.close();
}
static void hSave() {   // text/plain body
  NEEDAUTH
  String p = normPath(server.arg("p")); if (!p.length() || p == "/" || fsIsDir(p)) { sendErr("bad path"); return; }
  String b = server.arg("plain"); if (b.length() > 60000) { sendErr("too large"); return; }
  mkParents(p); File f = LittleFS.open(p, "w"); if (!f) { sendErr("cannot write"); return; }
  size_t w = f.write((const uint8_t*)b.c_str(), b.length()); f.close();
  if (w != b.length()) { LittleFS.remove(p); sendErr("disk full"); return; }
  sendOk();
}
static File upFile; static bool upOk = false;
static void hUploadData() {
  HTTPUpload& u = server.upload();
  if (u.status == UPLOAD_FILE_START) {
    upOk = false; if (!authed()) return;
    String p = normPath(server.arg("p")); if (!p.length() || p == "/" || fsIsDir(p)) return;
    mkParents(p); upFile = LittleFS.open(p, "w"); upOk = (bool)upFile;
  } else if (u.status == UPLOAD_FILE_WRITE) {
    if (upOk && upFile.write(u.buf, u.currentSize) != u.currentSize) upOk = false;
  } else if (u.status == UPLOAD_FILE_END || u.status == UPLOAD_FILE_ABORTED) {
    if (upFile) upFile.close();
    if (!upOk) { String p = normPath(server.arg("p")); if (p.length() > 1 && !fsIsDir(p)) LittleFS.remove(p); }
  }
}
static void hUploadDone() { upOk ? sendOk() : sendErr("upload failed (full or not signed in)", 507); }

static void hDesk() {
  NEEDAUTH
  if (server.method() == HTTP_POST) {
    String b = server.arg("plain"); if (b.length() > 14000) { sendErr("too large"); return; }
    writeAll(DESKFILE, b) ? sendOk() : sendErr("write failed"); return;
  }
  String s = readAll(DESKFILE); sendJson(s.length() ? s : String("{}"));
}

// ── thermal / led / pins ────────────────────────────────────────────────────
static void hThermal() {
  NEEDAUTH
  String a = server.arg("a");
  if (a == "set") {
    float w = server.arg("warn").toFloat(), t = server.arg("thr").toFloat(), s = server.arg("safe").toFloat();
    if (s < 30 || s > 80 || t > 85 || t < s + 3 || w <= s || w >= t) { sendErr("limits must satisfy: 30 ≤ safe, safe+3 ≤ throttle ≤ 85, safe < warn < throttle"); return; }
    osWarnT = w; osThrotT = t; osSafeT = s;
    prefs.putFloat("warn", w); prefs.putFloat("thr", t); prefs.putFloat("safe", s);
    sendOk(); return;
  }
  if (a == "test") { osTestUntil = millis() + 6000; sendOk(); return; }
  if (a == "defaults") { osWarnT = 55; osThrotT = MAX_TEMP_C; osSafeT = RESUME_TEMP_C; prefs.putFloat("warn", 55); prefs.putFloat("thr", MAX_TEMP_C); prefs.putFloat("safe", RESUME_TEMP_C); sendOk(); return; }
  sendErr("unknown action");
}
static void hLed() {
  NEEDAUTH
  if (server.hasArg("ov")) masterOverride = server.arg("ov").toInt() != 0;
  if (server.hasArg("mode")) { int m = server.arg("mode").toInt(); if (m >= 0 && m <= 4) forcedMode = (SystemMode)m; }
  if (server.hasArg("r")) solidR = constrain(server.arg("r").toInt(), 0, 255);
  if (server.hasArg("g")) solidG = constrain(server.arg("g").toInt(), 0, 255);
  if (server.hasArg("b")) solidB = constrain(server.arg("b").toInt(), 0, 255);
  if (server.hasArg("br")) masterBrightness = constrain(server.arg("br").toInt(), 0, 255);
  sendOk();
}
static void hPins() {
  NEEDAUTH
  if (server.method() == HTTP_POST) {
    int n = server.arg("n").toInt(), m = server.arg("m").toInt(), v = server.arg("v").toInt();
    if (n < 0 || n > 48 || pinLocked(n)) { sendErr("pin is reserved"); return; }
    if (m == 1) pinMode(n, INPUT); else if (m == 3) pinMode(n, INPUT_PULLUP); else if (m == 4) pinMode(n, INPUT_PULLDOWN);
    else if (m == 2) { digitalWrite(n, v ? HIGH : LOW); pinMode(n, OUTPUT); digitalWrite(n, v ? HIGH : LOW); }
    else { sendErr("bad mode"); return; }
    userPinMode[n] = m; sendOk(); return;
  }
  String o = "[";
  bool first = true;
  for (int n = 0; n < 49; n++) {
    if (!GPIO_IS_VALID_GPIO(n)) continue;
    if (!first) o += ","; first = false;
    bool flash = pinClass(n) == 2 && (n != 18 && n != 19 && n != 20);
    o += "{\"n\":"; o += n; o += ",\"v\":"; o += flash ? -1 : digitalRead(n);
    o += ",\"r\":\""; o += pinRole(n); o += "\",\"m\":"; o += (int)userPinMode[n]; o += ",\"l\":"; o += pinLocked(n) ? 1 : 0; o += "}";
  }
  o += "]"; sendJson(o);
}

// ── Wi-Fi / Bluetooth / system API ──────────────────────────────────────────
static void hWifi() {
  NEEDAUTH
  String a = server.arg("a");
  if (a == "scan") { WiFi.scanDelete(); WiFi.scanNetworks(true, false); sendOk(); return; }
  if (a == "result") {
    int n = WiFi.scanComplete();
    if (n == WIFI_SCAN_RUNNING) { sendJson("{\"state\":\"scanning\",\"list\":[]}"); return; }
    String o = "{\"state\":\"done\",\"list\":[";
    for (int i = 0; i < n && i < 30; i++) {
      if (i) o += ",";
      o += "{\"s\":\""; o += jesc(WiFi.SSID(i)); o += "\",\"r\":"; o += WiFi.RSSI(i);
      o += ",\"e\":"; o += WiFi.encryptionType(i) != WIFI_AUTH_OPEN ? 1 : 0; o += "}";
    }
    o += "]}"; if (n >= 0) WiFi.scanDelete(); sendJson(o); return;
  }
  if (a == "connect") {
    String s = server.arg("ssid"), p = server.arg("pass");
    if (!s.length() || s.length() > 32 || p.length() > 63) { sendErr("bad ssid/password"); return; }
    staSsid = s; staPass = p; staEnabled = true; prefs.putString("ssid", s); prefs.putString("pass", p); prefs.putBool("sta", true);
    WiFi.disconnect(false, false); WiFi.begin(s.c_str(), p.c_str()); staBeginMs = millis(); sendOk(); return;
  }
  if (a == "forget") {
    staSsid = ""; staPass = ""; prefs.remove("ssid"); prefs.remove("pass");
    WiFi.disconnect(false, true); if (!(WiFi.getMode() & WIFI_AP)) { WiFi.mode(WIFI_AP_STA); startAP(); } sendOk(); return;
  }
  if (a == "sta") {
    staEnabled = server.arg("on").toInt() != 0; prefs.putBool("sta", staEnabled);
    if (staEnabled && staSsid.length()) { WiFi.begin(staSsid.c_str(), staPass.c_str()); staBeginMs = millis(); } else WiFi.disconnect(false, false);
    sendOk(); return;
  }
  if (a == "nat") { natEnabled = server.arg("on").toInt() != 0; prefs.putBool("nat", natEnabled); natApply(); sendOk(); return; }
  if (a == "ap") {   // hotspot name / password / always-on
    String s = server.arg("ssid"), p = server.arg("pass");
    if (s.length() && s.length() <= 32) apSsid = s;
    if (p.length() >= 8 && p.length() <= 63) apPass = p; else if (p.length()) { sendErr("hotspot password needs 8–63 characters"); return; }
    if (server.hasArg("always")) {
      bool want = server.arg("always").toInt() != 0;
      if (!want && WiFi.status() != WL_CONNECTED) { sendErr("connect to a Wi-Fi network first, otherwise you could lock yourself out"); return; }
      apAlways = want;
    }
    prefs.putString("apssid", apSsid); prefs.putString("appass", apPass); prefs.putBool("apall", apAlways);
    if (apAlways) { startAP(); natApply(); } else WiFi.softAPdisconnect(false);
    sendOk(); return;
  }
  sendErr("unknown action");
}
static void hBt() {
  NEEDAUTH
#if ENABLE_BLE
  String a = server.arg("a");
  if (a == "en") {
    btEnabled = server.arg("on").toInt() != 0; prefs.putBool("bt", btEnabled);
    if (btEnabled) bleBegin(); else { if (btState == 0) bleEnd(); btList = "[]"; }
    sendOk(); return;
  }
  if (a == "scan") {
    if (!btEnabled) { sendErr("turn Bluetooth on first"); return; }
    if (thermalShutdown) { sendErr("locked down: too hot"); return; }
    if (btState == 0) xTaskCreate(btScanTask, "btscan", 6144, NULL, 1, NULL);
    sendOk(); return;
  }
  if (a == "result") { sendJson(String("{\"state\":") + (int)btState + ",\"list\":" + btList + "}"); return; }
#endif
  sendErr("Bluetooth not available in this build");
}
static void hPw() {
  NEEDAUTH
  if (!pwCheck(server.arg("old"))) { sendErr("current password is wrong", 403); return; }
  String n = server.arg("new"); if (n.length() < 4 || n.length() > 40) { sendErr("new password: 4–40 characters"); return; }
  pwSet(n); sendOk();
}
static void hSys() {
  NEEDAUTH
  String a = server.arg("a");
  if (a == "reboot") { restartAt = millis() + 600; sendOk(); return; }
  if (a == "host") {
    String h = server.arg("name"); h.trim(); h.toLowerCase();
    bool okc = h.length() >= 1 && h.length() <= 24; for (unsigned i = 0; i < h.length() && okc; i++) { char c = h[i]; if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-')) okc = false; }
    if (!okc) { sendErr("hostname: a–z, 0–9, dash (max 24)"); return; }
    hostName = h; prefs.putString("host", h); restartAt = millis() + 800; sendOk(); return;
  }
  if (a == "resetdesk") { LittleFS.remove(DESKFILE); sendOk(); return; }
  if (a == "format") { restartAt = millis() + 900; LittleFS.format(); sendOk(); return; }
  sendErr("unknown action");
}

// ============================================================================
//  Terminal (pre-defined commands)
// ============================================================================
static int tokenize(const String& s, String* out, int mx) {
  int n = 0, i = 0, L = s.length();
  while (i < L && n < mx) {
    while (i < L && s[i] == ' ') i++;
    if (i >= L) break;
    String t;
    if (s[i] == '"') { i++; while (i < L && s[i] != '"') t += s[i++]; i++; }
    else { while (i < L && s[i] != ' ') t += s[i++]; }
    out[n++] = t;
  }
  return n;
}
static String fmtSize(unsigned long b) {
  if (b < 1024) return String(b) + " B";
  if (b < 1048576UL) return String(b / 1024.0f, 1) + " KB";
  return String(b / 1048576.0f, 2) + " MB";
}
static String pad(String s, int w) { while ((int)s.length() < w) s += " "; return s; }
static const char* modeName(int m) { static const char* n[] = {"PASSTHROUGH", "IDLE", "MUSIC", "OFF", "SOLID"}; return (m >= 0 && m <= 4) ? n[m] : "?"; }
static String thermalState() { return thermalShutdown ? "LOCKDOWN (ERR 0x71)" : (rawTemp >= osWarnT ? "WARM" : "NORMAL"); }
// ── network tools (run from the Terminal) ───────────────────────────────────
static bool staUp() { return WiFi.status() == WL_CONNECTED; }
static bool resolveHost(const String& h, IPAddress& ip) { if (ip.fromString(h.c_str())) return true; return WiFi.hostByName(h.c_str(), ip) == 1; }
static String ipStr(uint32_t a) { return IPAddress(a).toString(); }
static uint16_t icmpSum(const uint8_t* b, int n) {
  uint32_t sum = 0; for (int i = 0; i + 1 < n; i += 2) sum += (b[i] << 8) | b[i + 1]; if (n & 1) sum += b[n - 1] << 8;
  while (sum >> 16) sum = (sum & 0xFFFF) + (sum >> 16); return (uint16_t)~sum;
}
static int icmpOpen(int toMs) {
  int sk = socket(AF_INET, SOCK_RAW, IPPROTO_ICMP); if (sk < 0) return -1;
  struct timeval tv; tv.tv_sec = toMs / 1000; tv.tv_usec = (toMs % 1000) * 1000; setsockopt(sk, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv)); return sk;
}
static void icmpSend(int sk, uint32_t dst, uint16_t id, uint16_t seq) {
  uint8_t p[40]; memset(p, 0, sizeof(p)); p[0] = 8; p[4] = id >> 8; p[5] = id & 255; p[6] = seq >> 8; p[7] = seq & 255;
  for (int i = 8; i < 40; i++) p[i] = 'a' + (i % 23);
  uint16_t c = icmpSum(p, 40); p[2] = c >> 8; p[3] = c & 255;
  struct sockaddr_in to; memset(&to, 0, sizeof(to)); to.sin_family = AF_INET; to.sin_addr.s_addr = dst;
#ifndef NO_SIN_LEN
  to.sin_len = sizeof(to);
#endif
  sendto(sk, p, 40, 0, (struct sockaddr*)&to, sizeof(to));
}
// returns 0 timeout, 1 echo reply, 2 "time exceeded" (a traceroute hop answering)
static int icmpWait(int sk, uint16_t id, uint16_t seq, uint32_t t0, int toMs, uint32_t& src, int& ttl, uint32_t& rttUs) {
  for (;;) {
    if ((int32_t)(micros() - t0) > toMs * 1000) return 0;
    uint8_t b[160]; struct sockaddr_in from; socklen_t fl = sizeof(from);
    int n = recvfrom(sk, b, sizeof(b), 0, (struct sockaddr*)&from, &fl); if (n <= 0) return 0;
    int ihl = (b[0] & 15) * 4; if (n < ihl + 8) continue;
    uint8_t* ic = b + ihl;
    if (ic[0] == 0 && (uint16_t)((ic[4] << 8) | ic[5]) == id && (uint16_t)((ic[6] << 8) | ic[7]) == seq) { src = from.sin_addr.s_addr; ttl = b[8]; rttUs = micros() - t0; return 1; }
    if (ic[0] == 11 && n >= ihl + 8 + 28) {
      uint8_t* oi = ic + 8; int oh = (oi[0] & 15) * 4;
      if (n >= ihl + 8 + oh + 8) { uint8_t* oc = oi + oh; if ((uint16_t)((oc[4] << 8) | oc[5]) == id && (uint16_t)((oc[6] << 8) | oc[7]) == seq) { src = from.sin_addr.s_addr; ttl = 0; rttUs = micros() - t0; return 2; } }
    }
  }
}
static String doPing(const String& host, int count) {
  if (!staUp()) return "ping: network unreachable (the ESP32 is not connected to Wi-Fi - Settings > Wi-Fi)\n";
  IPAddress ip; if (!resolveHost(host, ip)) return "ping: cannot resolve " + host + " (DNS failed)\n";
  int sk = icmpOpen(1000); if (sk < 0) return "ping: cannot open a raw socket on this build\n";
  String o = "PING " + host + " (" + ip.toString() + "): 32 data bytes\n"; uint16_t id = esp_random() & 0xFFFF; int ok = 0; uint32_t mn = 0xFFFFFFFFu, mx = 0, sum = 0;
  for (int i = 1; i <= count; i++) {
    uint32_t t0 = micros(); icmpSend(sk, (uint32_t)ip, id, i); uint32_t src = 0, rtt = 0; int ttl = 0;
    if (icmpWait(sk, id, i, t0, 1000, src, ttl, rtt) == 1) {
      ok++; if (rtt < mn) mn = rtt; if (rtt > mx) mx = rtt; sum += rtt;
      o += "40 bytes from " + ipStr(src) + ": icmp_seq=" + String(i) + " ttl=" + String(ttl) + " time=" + String(rtt / 1000.0f, 1) + " ms\n";
    } else o += "Request timeout for icmp_seq " + String(i) + "\n";
    if (i < count) { int rem = 800 - (int)((micros() - t0) / 1000); if (rem > 0) delay(rem); }
  }
  close(sk);
  o += "--- " + host + " ping statistics ---\n" + String(count) + " packets transmitted, " + String(ok) + " received, " + String((count - ok) * 100 / count) + "% packet loss\n";
  if (ok) o += "rtt min/avg/max = " + String(mn / 1000.0f, 1) + "/" + String(sum / ok / 1000.0f, 1) + "/" + String(mx / 1000.0f, 1) + " ms\n";
  return o;
}
static String doTrace(const String& host, int maxHops) {
  if (!staUp()) return "traceroute: network unreachable (not connected to Wi-Fi)\n";
  IPAddress ip; if (!resolveHost(host, ip)) return "traceroute: cannot resolve " + host + "\n";
  int sk = icmpOpen(900); if (sk < 0) return "traceroute: cannot open a raw socket on this build\n";
  String o = "traceroute to " + host + " (" + ip.toString() + "), " + String(maxHops) + " hops max\n"; uint16_t id = esp_random() & 0xFFFF;
  for (int ttl = 1; ttl <= maxHops; ttl++) {
    int t = ttl; setsockopt(sk, IPPROTO_IP, IP_TTL, &t, sizeof(t));
    uint32_t t0 = micros(); icmpSend(sk, (uint32_t)ip, id, ttl); uint32_t src = 0, rtt = 0; int tt = 0;
    int r = icmpWait(sk, id, ttl, t0, 900, src, tt, rtt);
    if (r == 0) o += pad(String(ttl), 3) + "*  (no reply)\n";
    else { o += pad(String(ttl), 3) + pad(ipStr(src), 18) + String(rtt / 1000.0f, 1) + " ms\n"; if (r == 1) break; }
  }
  close(sk); return o;
}
static String doNslookup(const String& host) {
  if (!staUp()) return "nslookup: network unreachable (not connected to Wi-Fi)\n";
  IPAddress ip; String o = "Server:  " + WiFi.dnsIP(0).toString() + "\n";
  if (!resolveHost(host, ip)) return o + "** can't resolve " + host + "\n";
  return o + "Name:    " + host + "\nAddress: " + ip.toString() + "\n";
}
static String ifconfigText() {
  bool sta = staUp(), ap = (WiFi.getMode() & WIFI_AP);
  String o = String("sta  : ") + (sta ? "UP  " + WiFi.SSID() + "  ch " + String(WiFi.channel()) + "  " + String(WiFi.RSSI()) + " dBm" : String("down")) + "\n";
  if (sta) o += "       inet " + WiFi.localIP().toString() + "  mask " + WiFi.subnetMask().toString() + "  gw " + WiFi.gatewayIP().toString() + "\n       dns " + WiFi.dnsIP(0).toString() + " / " + WiFi.dnsIP(1).toString() + "   mac " + WiFi.macAddress() + "\n";
  o += String("ap   : ") + (ap ? "UP  " + apSsid + "  inet " + WiFi.softAPIP().toString() + "  clients " + String(WiFi.softAPgetStationNum()) + "  mac " + WiFi.softAPmacAddress() : String("down")) + "\n";
  o += String("nat  : ") + (natEnabled ? "on" : "off") + (natRunning ? " (ACTIVE)" : " (inactive)") + "   dns-forwarder: " + String((unsigned long)dnsQ) + " queries / " + String((unsigned long)dnsA) + " answered\n";
  o += "mdns : http://" + hostName + ".local\n"; return o;
}
static String doNtp() {
  if (!staUp()) return "ntp: network unreachable (not connected to Wi-Fi)\n";
  configTime(0, 0, "pool.ntp.org", "time.cloudflare.com", "time.google.com");
  for (int i = 0; i < 25 && time(nullptr) < 1700000000L; i++) delay(200);
  time_t t = time(nullptr); if (t < 1700000000L) return "ntp: no answer (is the internet reachable? try 'nettest')\n";
  char b[48]; struct tm tmv; gmtime_r(&t, &tmv); strftime(b, sizeof(b), "%a %b %d %H:%M:%S %Y UTC\n", &tmv); return String("clock synced: ") + b;
}
static String doNettest() {
  bool sta = staUp(); String o = String(sta ? "[ ok ]  " : "[FAIL]  ") + "Wi-Fi uplink: " + (sta ? WiFi.SSID() + "  " + WiFi.localIP().toString() + "  " + String(WiFi.RSSI()) + " dBm" : String("not connected")) + "\n";
  if (!sta) return o + "        -> connect to your Wi-Fi first (Settings > Wi-Fi)\n";
  int sk = icmpOpen(1500);
  auto probe = [&](IPAddress ip) -> int {
    if (sk < 0) return -1; uint16_t id = esp_random() & 0xFFFF; uint32_t t0 = micros(), src = 0, rtt = 0; int ttl = 0; icmpSend(sk, (uint32_t)ip, id, 1);
    return icmpWait(sk, id, 1, t0, 1500, src, ttl, rtt) == 1 ? (int)(rtt / 1000) : -1;
  };
  int g = probe(WiFi.gatewayIP()); o += String(g >= 0 ? "[ ok ]  " : "[FAIL]  ") + "router " + WiFi.gatewayIP().toString() + (g >= 0 ? "  " + String(g) + " ms" : String("  no reply")) + "\n";
  int w = probe(IPAddress(1, 1, 1, 1)); o += String(w >= 0 ? "[ ok ]  " : "[FAIL]  ") + "internet (ping 1.1.1.1)" + (w >= 0 ? "  " + String(w) + " ms" : String("  no reply - router has no internet?")) + "\n";
  IPAddress ip; bool d = WiFi.hostByName("example.com", ip) == 1; o += String(d ? "[ ok ]  " : "[FAIL]  ") + "DNS (example.com)" + (d ? "  -> " + ip.toString() : String("  failed")) + "\n";
  if (sk >= 0) close(sk);
  o += String(natRunning ? "[ ok ]  " : "[ -- ]  ") + "internet sharing: " + (natEnabled ? (natRunning ? "ACTIVE" : "enabled, waiting for uplink") : String("off")) + "  (hotspot clients: " + String(WiFi.softAPgetStationNum()) + ")\n";
  o += "        DNS forwarder: " + String((unsigned long)dnsQ) + " queries / " + String((unsigned long)dnsA) + " answered\n";
  o += String((g >= 0 && w >= 0 && d) ? "=> uplink is healthy" : "=> the ESP32 itself has no working internet - fix that first (router / signal / DNS)") + "\n"; return o;
}
// HTTP(S) client for curl / wget. A sink stream stops the download after the preview.
class PreviewSink : public Stream {
 public: String s; size_t lim = 1200;
  int available() { return 0; } int read() { return -1; } int peek() { return -1; } void flush() {}
  size_t write(uint8_t c) { if (s.length() >= lim) return 0; s += (c >= 32 || c == '\n' || c == '\t') ? (char)c : '.'; return 1; }
  size_t write(const uint8_t* b, size_t n) { size_t k = 0; while (k < n && write(b[k])) k++; return k; }
};
static String doHttp(String url, const String& savePath, bool headOnly) {
  if (!staUp()) return "network unreachable (the ESP32 is not connected to Wi-Fi)\n";
  if (!url.startsWith("http://") && !url.startsWith("https://")) url = "http://" + url;
  bool https = url.startsWith("https://");
  if (https && ESP.getMaxAllocHeap() < 48000) return "not enough free memory for HTTPS right now (try: bt off)\n";
  WiFiClient plain; WiFiClientSecure sec; if (https) sec.setInsecure();
  HTTPClient http; http.setUserAgent("Continuum/6"); http.setTimeout(8000); http.setConnectTimeout(6000); http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
  const char* keys[] = {"Content-Type"}; http.collectHeaders(keys, 1);
  if (!(https ? http.begin(sec, url) : http.begin(plain, url))) return "cannot open that URL\n";
  int code = headOnly ? http.sendRequest("HEAD") : http.GET();
  if (code <= 0) { String e = HTTPClient::errorToString(code); http.end(); return "request failed: " + e + "\n"; }
  int len = http.getSize(); String ct = http.header("Content-Type");
  if (savePath.length()) {
    if (code != 200) { http.end(); return "server answered HTTP " + String(code) + " - nothing saved\n"; }
    size_t freeB = LittleFS.totalBytes() - LittleFS.usedBytes();
    if (len > 0 && (size_t)len > freeB) { http.end(); return "not enough free storage (" + fmtSize(freeB) + " free, file is " + fmtSize(len) + ")\n"; }
    mkParents(savePath); File f = LittleFS.open(savePath, "w"); if (!f) { http.end(); return "cannot create " + savePath + "\n"; }
    int w = http.writeToStream(&f); f.close(); http.end();
    if (w <= 0) { LittleFS.remove(savePath); return "download failed\n"; }
    return "saved " + fmtSize(w) + " -> " + savePath + "\n";
  }
  String o = "HTTP " + String(code) + "   " + (ct.length() ? ct : String("?")) + "   " + (len >= 0 ? fmtSize(len) : String("unknown size")) + "\n";
  if (!headOnly) { PreviewSink sink; http.writeToStream(&sink); o += sink.s; if (sink.s.length() >= sink.lim) o += "\n... (preview limited to 1200 bytes; use wget to save the whole file)"; o += "\n"; }
  http.end(); return o;
}

static void treeRec(const String& p, const String& pre, String& o, int depth) {
  if (depth > 5 || o.length() > 3000) return;
  std::vector<String> n = listNames(p);
  for (size_t i = 0; i < n.size(); i++) {
    if (n[i][0] == '.') continue;
    String c = joinPath(p, n[i]); bool d = fsIsDir(c), last = (i + 1 == n.size());
    o += pre + (last ? "└─ " : "├─ ") + n[i] + (d ? "/" : "") + "\n";
    if (d) treeRec(c, pre + (last ? "   " : "│  "), o, depth + 1);
  }
}

static String termExec(String line, String& cwd) {
  line.trim(); if (!line.length()) return "";
  String o;
  // echo with redirection
  if (line.startsWith("echo ") || line == "echo") {
    String rest = line.length() > 5 ? line.substring(5) : String("");
    int ap = rest.indexOf(">>"), tr = rest.indexOf('>');
    if (tr >= 0) {
      bool append = (ap >= 0 && ap == tr);
      String txt = rest.substring(0, tr); txt.trim();
      String fn = rest.substring(tr + (append ? 2 : 1)); fn.trim();
      if (txt.length() >= 2 && txt[0] == '"' && txt[txt.length() - 1] == '"') txt = txt.substring(1, txt.length() - 1);
      String p = resolve(cwd, fn); if (!p.length() || p == "/" || fsIsDir(p)) return "echo: bad file name\n";
      String cur = append ? readAll(p.c_str()) : String("");
      mkParents(p); return writeAll(p.c_str(), cur + txt + "\n") ? "" : "echo: write failed (disk full?)\n";
    }
    if (rest.length() >= 2 && rest[0] == '"' && rest[rest.length() - 1] == '"') rest = rest.substring(1, rest.length() - 1);
    return rest + "\n";
  }
  String a[8]; int n = tokenize(line, a, 8); String c = a[0]; c.toLowerCase();

  if (c == "help") {
    return "Continuum OS terminal — commands\n"
           "  system   : ver  uname  hostname  uptime  date  free  df  neofetch  whoami  reboot\n"
           "  hardware : temp  thermal [set warn|throttle|safe N | test | defaults]  status  pins  pin N\n"
           "             gpio mode N in|out|up|down   gpio write N 0|1   gpio read N\n"
           "  lighting : led status | led mode auto|idle|music|off|solid|pass | led color R G B | led bright N\n"
           "  network  : wifi status|scan|connect SSID PASS|forget   nat on|off|fix   bt status|on|off|scan   apps\n"
           "  internet : ping [-c N] HOST  traceroute HOST  nslookup HOST  ifconfig  nettest  ntp  curl [-I] URL  wget URL [file]\n"
           "  files    : ls [-l] [path]  cd  pwd  cat  mkdir  touch  rm [-r]  mv  cp  trash  du  tree  echo text > file\n"
           "  other    : clear  history  help\n";
  }
  if (c == "ver" || c == "version") return String("Continuum OS ") + OS_VERSION + " (V5 core) on " CHIP_NAME "\n";
  if (c == "uname") return String("ContinuumOS ") + hostName + " " + OS_VERSION + " " CHIP_NAME + " " + String(ESP.getCpuFreqMHz()) + "MHz\n";
  if (c == "hostname") return hostName + "\n";
  if (c == "whoami") return "admin\n";
  if (c == "uptime") { unsigned long s = millis() / 1000; return "up " + String(s / 3600) + "h " + String((s / 60) % 60) + "m " + String(s % 60) + "s\n"; }
  if (c == "date") { time_t t = time(nullptr); if (t < 1700000000L) return "clock not set yet (sign in from the desktop to sync it)\n"; char b[40]; struct tm tmv; localtime_r(&t, &tmv); strftime(b, sizeof(b), "%a %b %d %H:%M:%S %Y\n", &tmv); return String(b); }
  if (c == "free") return "heap free : " + fmtSize(ESP.getFreeHeap()) + "\nheap min  : " + fmtSize(ESP.getMinFreeHeap()) + "\nlargest   : " + fmtSize(ESP.getMaxAllocHeap()) + "\n";
  if (c == "df") {
    unsigned long t = LittleFS.totalBytes(), u = LittleFS.usedBytes();
    return "Filesystem   Size      Used      Avail     Use%\nflash(/)     " + pad(fmtSize(t), 10) + pad(fmtSize(u), 10) + pad(fmtSize(t - u), 10) + String(t ? (u * 100UL / t) : 0) + "%\n";
  }
  if (c == "temp") {
    return "Chip temperature : " + String(currentTemp, 1) + " °C   (raw " + String(rawTemp, 1) + ")\n" +
           "Warn / Throttle / Safe : " + String(osWarnT, 0) + " / " + String(osThrotT, 0) + " / " + String(osSafeT, 0) + " °C\n" +
           "State : " + thermalState() + "\n";
  }
  if (c == "thermal") {
    String s = n > 1 ? a[1] : String(""); s.toLowerCase();
    if (s == "test") { osTestUntil = millis() + 6000; return "Lockdown pattern test: 3 red blinks for 6 s...\n"; }
    if (s == "defaults") { osWarnT = 55; osThrotT = MAX_TEMP_C; osSafeT = RESUME_TEMP_C; prefs.putFloat("warn", 55); prefs.putFloat("thr", MAX_TEMP_C); prefs.putFloat("safe", RESUME_TEMP_C); return "limits restored to 55 / 60 / 50\n"; }
    if (s == "set" && n >= 4) {
      String k = a[2]; k.toLowerCase(); float v = a[3].toFloat(), w = osWarnT, t = osThrotT, sf = osSafeT;
      if (k == "warn") w = v; else if (k == "throttle") t = v; else if (k == "safe") sf = v; else return "usage: thermal set warn|throttle|safe N\n";
      if (sf < 30 || sf > 80 || t > 85 || t < sf + 3 || w <= sf || w >= t) return "rejected: need safe < warn < throttle, safe ≥ 30, throttle ≤ 85, throttle ≥ safe+3\n";
      osWarnT = w; osThrotT = t; osSafeT = sf; prefs.putFloat("warn", w); prefs.putFloat("thr", t); prefs.putFloat("safe", sf); return "saved\n";
    }
    return "warn " + String(osWarnT, 0) + "  throttle(lockdown) " + String(osThrotT, 0) + "  safe(resume) " + String(osSafeT, 0) + " °C   events: " + String((unsigned long)osLockEvents) + "\nstate: " + thermalState() + "\n";
  }
  if (c == "status") {
    bool au = lastAudioPacketTime && millis() - lastAudioPacketTime < 2000;
    return String("Mode          : ") + modeName(actualMode) + (masterOverride ? "  (manual override)" : "  (auto)") + "\n" +
           "Thermal       : " + thermalState() + "\n" +
           "Temperature   : " + String(currentTemp, 1) + " °C\n" +
           "PC audio link : " + (au ? "ACTIVE" : "idle") + "   system volume " + String((int)systemVolume) + "%\n" +
           "Brightness    : " + String((int)masterBrightness) + "/255   solid colour " + String((int)solidR) + "," + String((int)solidG) + "," + String((int)solidB) + "\n" +
           "Passthrough   : " + (hardwareBypassActive ? "ACTIVE" : "off") + "\n" +
           "Wi-Fi         : " + (WiFi.status() == WL_CONNECTED ? WiFi.SSID() + "  " + WiFi.localIP().toString() : String("not connected")) + "\n" +
           "Hotspot       : " + ((WiFi.getMode() & WIFI_AP) ? apSsid + "  " + WiFi.softAPIP().toString() : String("off")) + "\n";
  }
  if (c == "pins") {
    o = "GPIO  LEVEL  ROLE         MODE\n";
    const char* mn[] = {"-", "input", "output", "in+pullup", "in+pulldown"};
    for (int p = 0; p < 49; p++) {
      if (!GPIO_IS_VALID_GPIO(p)) continue;
      bool fl = pinClass(p) == 2 && p != 18 && p != 19 && p != 20;
      o += pad(String(p), 6) + pad(fl ? String("--") : String(digitalRead(p)), 7) + pad(String(pinRole(p)), 13) + mn[userPinMode[p] % 5] + "\n";
    }
    return o;
  }
  if (c == "pin") {
    if (n < 2) return "usage: pin N\n"; int p = a[1].toInt();
    if (p < 0 || p > 48 || !GPIO_IS_VALID_GPIO(p)) return "no such pin\n";
    if (pinClass(p) == 2 && p != 18 && p != 19 && p != 20) return "GPIO" + String(p) + ": " + pinNote(p) + " (not readable)\n";
    return "GPIO" + String(p) + " = " + String(digitalRead(p)) + "   " + pinRole(p) + "\n";
  }
  if (c == "gpio") {
    if (n < 3) return "usage: gpio mode N in|out|up|down | gpio write N 0|1 | gpio read N\n";
    String s = a[1]; s.toLowerCase(); int p = a[2].toInt();
    if (p < 0 || p > 48 || !GPIO_IS_VALID_GPIO(p)) return "no such pin\n";
    if (s == "read") return "GPIO" + String(p) + " = " + String(digitalRead(p)) + "\n";
    if (pinLocked(p)) return "GPIO" + String(p) + " is reserved (" + pinRole(p) + ") — refusing\n";
    if (s == "mode" && n >= 4) {
      String m = a[3]; m.toLowerCase();
      if (m == "in") { pinMode(p, INPUT); userPinMode[p] = 1; } else if (m == "out") { pinMode(p, OUTPUT); userPinMode[p] = 2; }
      else if (m == "up") { pinMode(p, INPUT_PULLUP); userPinMode[p] = 3; } else if (m == "down") { pinMode(p, INPUT_PULLDOWN); userPinMode[p] = 4; }
      else return "mode: in|out|up|down\n";
      return "GPIO" + String(p) + " -> " + m + "\n";
    }
    if (s == "write" && n >= 4) { int v = a[3].toInt() ? 1 : 0; pinMode(p, OUTPUT); digitalWrite(p, v); userPinMode[p] = 2; return "GPIO" + String(p) + " <- " + String(v) + "\n"; }
    return "usage: gpio mode N in|out|up|down | gpio write N 0|1 | gpio read N\n";
  }
  if (c == "led") {
    String s = n > 1 ? a[1] : String("status"); s.toLowerCase();
    if (s == "mode" && n >= 3) {
      String m = a[2]; m.toLowerCase();
      if (m == "auto") masterOverride = false;
      else if (m == "idle") { masterOverride = true; forcedMode = MODE_IDLE; }
      else if (m == "music") { masterOverride = true; forcedMode = MODE_MUSIC; }
      else if (m == "off") { masterOverride = true; forcedMode = MODE_OFF; }
      else if (m == "solid") { masterOverride = true; forcedMode = MODE_SOLID; }
      else if (m == "pass") { masterOverride = true; forcedMode = MODE_PASSTHROUGH; }
      else return "mode: auto|idle|music|off|solid|pass\n";
      return "led mode -> " + m + "\n";
    }
    if (s == "color" && n >= 5) { solidR = constrain(a[2].toInt(), 0, 255); solidG = constrain(a[3].toInt(), 0, 255); solidB = constrain(a[4].toInt(), 0, 255); return "solid colour set (use: led mode solid)\n"; }
    if (s == "bright" && n >= 3) { masterBrightness = constrain(a[2].toInt(), 0, 255); return "brightness " + String((int)masterBrightness) + "\n"; }
    return String("mode ") + modeName(actualMode) + (masterOverride ? " (manual)" : " (auto)") + ", brightness " + String((int)masterBrightness) + ", solid " + String((int)solidR) + "," + String((int)solidG) + "," + String((int)solidB) + "\n";
  }
  if (c == "wifi") {
    String s = n > 1 ? a[1] : String("status"); s.toLowerCase();
    if (s == "scan") {
      int r = WiFi.scanComplete();
      if (r == WIFI_SCAN_FAILED || r == -2) { WiFi.scanNetworks(true, false); return "scanning… run 'wifi scan' again in 3 seconds\n"; }
      if (r == WIFI_SCAN_RUNNING) return "still scanning…\n";
      o = "SSID                              RSSI  SEC\n";
      for (int i = 0; i < r && i < 20; i++) o += pad(WiFi.SSID(i), 34) + pad(String(WiFi.RSSI(i)), 6) + (WiFi.encryptionType(i) == WIFI_AUTH_OPEN ? "open" : "secured") + "\n";
      WiFi.scanDelete(); return o;
    }
    if (s == "connect" && n >= 3) { staSsid = a[2]; staPass = n >= 4 ? a[3] : String(""); staEnabled = true; prefs.putString("ssid", staSsid); prefs.putString("pass", staPass); prefs.putBool("sta", true); WiFi.disconnect(false, false); WiFi.begin(staSsid.c_str(), staPass.c_str()); staBeginMs = millis(); return "connecting to " + staSsid + " … check 'wifi status'\n"; }
    if (s == "forget") { staSsid = ""; staPass = ""; prefs.remove("ssid"); prefs.remove("pass"); WiFi.disconnect(false, true); return "saved network forgotten\n"; }
    bool sta = WiFi.status() == WL_CONNECTED;
    return String("station : ") + (sta ? WiFi.SSID() + "  " + WiFi.localIP().toString() + "  " + String(WiFi.RSSI()) + " dBm" : String("not connected")) + "\n" +
           "hotspot : " + ((WiFi.getMode() & WIFI_AP) ? apSsid + "  " + WiFi.softAPIP().toString() + "  clients " + String(WiFi.softAPgetStationNum()) : String("off")) + "\n" +
           "mDNS    : http://" + hostName + ".local\n";
  }
  if (c == "nat") {
    String x = n > 1 ? a[1] : String("status"); x.toLowerCase();
    if (x == "on" || x == "off") { natEnabled = (x == "on"); prefs.putBool("nat", natEnabled); natApply(); }
    if (x == "fix" || x == "restart") { dnsSrv.stop(); dnsUp.stop(); dnsOn = false; dnsStart(); natRunning = false; natApply(); return "internet sharing re-initialised\n" + ifconfigText(); }
    return String("internet sharing: ") + (natEnabled ? "on" : "off") + (natRunning ? " (ACTIVE)" : " (inactive - needs a Wi-Fi uplink)") + "\n" + ifconfigText() + "tip: 'nat fix' re-initialises it, 'nettest' checks the uplink\n";
  }
  if (c == "ping") {
    // note: constrain() is a macro - never pass ++i into it
    int cnt = 4; String hst; for (int i = 1; i < n; i++) { if (a[i] == "-c" && i + 1 < n) { int v = a[i + 1].toInt(); i++; cnt = v < 1 ? 1 : (v > 10 ? 10 : v); } else hst = a[i]; }
    if (!hst.length()) return "usage: ping [-c COUNT] HOST     e.g. ping 8.8.8.8   ping google.com\n"; return doPing(hst, cnt);
  }
  if (c == "traceroute" || c == "tracert") {
    int mh = 12; String hst; for (int i = 1; i < n; i++) { if (a[i] == "-m" && i + 1 < n) { int v = a[i + 1].toInt(); i++; mh = v < 1 ? 1 : (v > 20 ? 20 : v); } else hst = a[i]; }
    if (!hst.length()) return "usage: traceroute [-m MAXHOPS] HOST\n"; return doTrace(hst, mh);
  }
  if (c == "nslookup" || c == "dig" || c == "host") { if (n < 2) return "usage: nslookup HOST\n"; return doNslookup(a[1]); }
  if (c == "ifconfig" || c == "net" || c == "ip") return ifconfigText();
  if (c == "ntp") return doNtp();
  if (c == "nettest" || c == "internet") return doNettest();
  if (c == "curl") {
    bool hd = false; String u; for (int i = 1; i < n; i++) { if (a[i] == "-I") hd = true; else u = a[i]; }
    if (!u.length()) return "usage: curl [-I] URL      (http and https; shows a preview)\n"; return doHttp(u, "", hd);
  }
  if (c == "wget") {
    if (n < 2) return "usage: wget URL [file]      saves into /Downloads by default\n";
    String nm = a[1]; int q = nm.indexOf('?'); if (q > 0) nm = nm.substring(0, q); nm = nm.substring(nm.lastIndexOf('/') + 1); String clean;
    for (unsigned i = 0; i < nm.length() && clean.length() < 28; i++) { char ch = nm[i]; if (isalnum((unsigned char)ch) || ch == '.' || ch == '-' || ch == '_') clean += ch; }
    if (!clean.length() || clean[0] == '.') clean = "index.html";
    String p = n >= 3 ? resolve(cwd, a[2]) : String("/Downloads/") + clean; if (!p.length() || p == "/") return "wget: bad file name\n";
    if (fsIsDir(p)) p = joinPath(p, clean); if (fsExists(p)) return "wget: " + p + " already exists\n";
    return doHttp(a[1], p, false);
  }
  if (c == "apps") {
    std::vector<String> v = listNames("/Apps"); if (!v.size()) return "no user apps installed (open App Manager in the desktop)\n";
    for (size_t i = 0; i < v.size(); i++) { uint32_t b = 0, f = 0, d = 0; dirInfo("/Apps/" + v[i], b, f, d); o += pad(v[i], 26) + String(f) + " files  " + fmtSize(b) + "\n"; }
    return o;
  }
  if (c == "bt") {
#if ENABLE_BLE
    String s = n > 1 ? a[1] : String("status"); s.toLowerCase();
    if (s == "on") { btEnabled = true; prefs.putBool("bt", true); bleBegin(); return "Bluetooth on (visible as '" + hostName + "')\n"; }
    if (s == "off") { btEnabled = false; prefs.putBool("bt", false); if (btState == 0) bleEnd(); return "Bluetooth off\n"; }
    if (s == "scan") { if (!btEnabled) return "turn Bluetooth on first\n"; if (btState == 0) xTaskCreate(btScanTask, "btscan", 6144, NULL, 1, NULL); return "scanning for 5 s… then run 'bt status'\n"; }
    if (btState) return "scanning…\n";
    return String("Bluetooth: ") + (btEnabled ? "on" : "off") + "\nlast scan: " + btList + "\n";
#else
    return "Bluetooth not compiled in\n";
#endif
  }
  if (c == "neofetch" || c == "sysinfo") {
    unsigned long s = millis() / 1000;
    return "   ____            _   _                                admin@" + hostName + "\n"
           "  / ___|___  _ __ | |_(_)_ __  _   _ _   _ _ __ ___    ---------------\n"
           " | |   / _ \\| '_ \\| __| | '_ \\| | | | | | | '_ ` _ \\   OS     : Continuum OS " OS_VERSION "\n"
           " | |__| (_) | | | | |_| | | | | |_| | |_| | | | | | |  Chip   : " CHIP_NAME " @ " + String(ESP.getCpuFreqMHz()) + " MHz\n"
           "  \\____\\___/|_| |_|\\__|_|_| |_|\\__,_|\\__,_|_| |_| |_|  Uptime : " + String(s / 3600) + "h " + String((s / 60) % 60) + "m\n"
           "                                                       Temp   : " + String(currentTemp, 1) + " °C\n"
           "                                                       Heap   : " + fmtSize(ESP.getFreeHeap()) + " free\n"
           "                                                       Disk   : " + fmtSize(LittleFS.usedBytes()) + " / " + fmtSize(LittleFS.totalBytes()) + "\n";
  }
  if (c == "reboot") { restartAt = millis() + 800; return "rebooting… (LEDs/USB link restart; the desktop reconnects by itself)\n"; }

  // ---- files ----
  if (c == "pwd") return cwd + "\n";
  if (c == "cd") {
    String p = n > 1 ? resolve(cwd, a[1]) : String("/");
    if (!p.length()) return "cd: invalid path\n"; if (!fsIsDir(p)) return "cd: no such directory: " + a[1] + "\n";
    cwd = p; return "";
  }
  if (c == "ls") {
    bool lng = false; String path = cwd;
    for (int i = 1; i < n; i++) { if (a[i] == "-l" || a[i] == "-la") lng = true; else path = resolve(cwd, a[i]); }
    if (!path.length() || !fsExists(path)) return "ls: cannot access\n";
    if (!fsIsDir(path)) return baseName(path) + "\n";
    File d = LittleFS.open(path);
    String dirs, files;
    for (File f = d.openNextFile(); f; f = d.openNextFile()) {
      String nm = childName(f); if (nm[0] == '.') { f.close(); continue; }
      if (f.isDirectory()) dirs += (lng ? "d  " + pad("-", 10) + nm + "/\n" : nm + "/  ");
      else files += (lng ? "-  " + pad(fmtSize(f.size()), 10) + nm + "\n" : nm + "  ");
      f.close();
    }
    d.close(); o = dirs + files; if (!lng && o.length()) o += "\n"; return o.length() ? o : String("(empty)\n");
  }
  if (c == "tree") { String p = n > 1 ? resolve(cwd, a[1]) : cwd; if (!p.length() || !fsIsDir(p)) return "tree: no such directory\n"; o = p + "\n"; treeRec(p, "", o, 0); return o; }
  if (c == "cat" || c == "head") {
    if (n < 2) return "usage: cat FILE\n"; String p = resolve(cwd, a[1]);
    if (!p.length() || !fsExists(p) || fsIsDir(p)) return "cat: no such file\n";
    File f = LittleFS.open(p, "r"); size_t sz = f.size(); String s; s.reserve(1200);
    while (f.available() && s.length() < 3000) { char ch = f.read(); s += (ch == 0 ? '.' : ch); }
    f.close(); if (sz > 3000) s += "\n… (truncated, " + fmtSize(sz) + ")"; return s + "\n";
  }
  if (c == "mkdir") { if (n < 2) return "usage: mkdir NAME\n"; String p = resolve(cwd, a[1]); if (!p.length() || p == "/") return "mkdir: invalid name\n"; if (fsExists(p)) return "mkdir: already exists\n"; return mkdirs(p) ? "" : "mkdir: failed\n"; }
  if (c == "touch") { if (n < 2) return "usage: touch NAME\n"; String p = resolve(cwd, a[1]); if (!p.length() || p == "/" || fsIsDir(p)) return "touch: invalid name\n"; if (!fsExists(p)) { mkParents(p); File f = LittleFS.open(p, "w"); if (!f) return "touch: failed\n"; f.close(); } return ""; }
  if (c == "rm") {
    bool rec = false; String t;
    for (int i = 1; i < n; i++) { if (a[i] == "-r" || a[i] == "-rf") rec = true; else t = a[i]; }
    if (!t.length()) return "usage: rm [-r] PATH\n"; String p = resolve(cwd, t);
    if (!p.length() || p == "/" || !fsExists(p)) return "rm: cannot remove\n";
    if (fsIsDir(p) && !rec) return "rm: is a directory (use -r)\n";
    return rmRf(p) ? "" : "rm: failed\n";
  }
  if (c == "trash") { if (n < 2) return "usage: trash PATH\n"; String p = resolve(cwd, a[1]); if (!p.length() || p == "/" || !fsExists(p)) return "trash: not found\n"; return trashPut(p).length() ? "moved to /Trash\n" : "trash: failed\n"; }
  if (c == "mv" || c == "cp") {
    if (n < 3) return "usage: " + c + " SRC DST\n";
    String s = resolve(cwd, a[1]), d = resolve(cwd, a[2]);
    if (!s.length() || !d.length() || s == "/" || !fsExists(s)) return c + ": bad source\n";
    if (fsIsDir(d)) d = joinPath(d, baseName(s));
    if (fsExists(d)) return c + ": destination exists\n";
    if (fsIsDir(s) && d.startsWith(s + "/")) return c + ": cannot copy a folder into itself\n";
    if (c == "mv") { mkParents(d); return LittleFS.rename(s, d) ? "" : "mv: failed\n"; }
    return copyRec(s, d) ? "" : "cp: failed (disk full?)\n";
  }
  if (c == "du") { String p = n > 1 ? resolve(cwd, a[1]) : cwd; if (!p.length() || !fsExists(p)) return "du: not found\n"; uint32_t b = 0, f = 0, d = 0; dirInfo(p, b, f, d); return fmtSize(b) + "  in " + String(f) + " files, " + String(d) + " folders\n"; }
  if (c == "clear" || c == "history" || c == "exit") return "";
  return c + ": command not found — type 'help'\n";
}
static void hTerm() {
  NEEDAUTH
  String cwd = normPath(server.arg("cwd")); if (!cwd.length() || !fsIsDir(cwd)) cwd = "/";
  String out = termExec(server.arg("cmd"), cwd);
  sendJson("{\"out\":\"" + jesc(out) + "\",\"cwd\":\"" + jesc(cwd) + "\"}");
}

// ============================================================================
//  Task + setup
// ============================================================================
static void osTick() {
  uint32_t now = millis();
  if (restartAt && (int32_t)(now - restartAt) > 0) ESP.restart();
  static uint32_t last = 0; if (now - last < 1000) return; last = now;

  bool conn = WiFi.status() == WL_CONNECTED;
  static uint32_t lastSip = 0, lastNatAssert = 0;
  uint32_t sip = conn ? (uint32_t)WiFi.localIP() : 0;
  if (conn != wasConn || sip != lastSip) {                                   // link up/down or new IP from the router
    if (conn) { mdnsRestart(); configTime(0, 0, "pool.ntp.org", "time.cloudflare.com"); }   // keeps the clock right (non-blocking)
    natApply();
  } else if (natRunning && now - lastNatAssert > 10000) { lastNatAssert = now; WiFi.AP.enableNAPT(true); }   // cheap re-assert
  wasConn = conn; lastSip = sip;
  // never let the user get locked out: no connection + no hotspot for 25 s -> hotspot comes back
  if (!conn && !(WiFi.getMode() & WIFI_AP) && now - staBeginMs > 25000) { WiFi.mode(WIFI_AP_STA); startAP(); }
  if (thermalShutdown != lastLockSeen) {
    lastLockSeen = thermalShutdown;
    WiFi.setTxPower(thermalShutdown ? WIFI_POWER_5dBm : WIFI_POWER_11dBm);   // run cooler while locked down
    if (thermalShutdown) osLockEvents++;
    natApply();                                                              // pause internet sharing while locked down
  }
}
static void webTask(void*) {
  for (;;) { server.handleClient(); dnsTick(); osTick(); vTaskDelay(pdMS_TO_TICKS(2)); }
}

static void osBegin() {
  osLoad();
  fsOk = LittleFS.begin(true);
  if (fsOk) {
    const char* dirs[] = {"/.sys", "/Desktop", "/Documents", "/Downloads", "/Pictures", "/Apps", "/Trash"};
    for (int i = 0; i < 7; i++) if (!fsIsDir(dirs[i])) LittleFS.mkdir(dirs[i]);
    if (!fsExists("/Documents/Welcome.txt"))
      writeAll("/Documents/Welcome.txt",
               "Welcome to Continuum OS!\n\n"
               "- Everything you create here is stored in the ESP32's flash and survives reboots.\n"
               "- Drag files from your PC onto the desktop or a folder window to upload them.\n"
               "- Open the Terminal and type 'help'.\n"
               "- Settings > Thermal lets you set the warning / lockdown / safe temperatures.\n"
               "- The USB link to your PC (music lighting) keeps working exactly as before.\n");
  }
  wifiApply();
  dnsStart();
  mdnsRestart();
#if ENABLE_BLE
  if (btEnabled) bleBegin();
#endif
  server.on("/", HTTP_GET, hRoot);
  server.on("/sdk.js", HTTP_GET, hSdk);
  server.on("/api/apptoken", HTTP_POST, hAppToken);
  server.on("/api/login", HTTP_POST, hLogin);
  server.on("/api/status", HTTP_GET, hStatus);
  server.on("/api/ls", HTTP_GET, hLs);
  server.on("/api/info", HTTP_GET, hInfo);
  server.on("/api/fs", HTTP_POST, hFs);
  server.on("/api/read", HTTP_GET, hRead);
  server.on("/api/save", HTTP_POST, hSave);
  server.on("/api/upload", HTTP_POST, hUploadDone, hUploadData);
  server.on("/api/desk", HTTP_ANY, hDesk);
  server.on("/api/thermal", HTTP_POST, hThermal);
  server.on("/api/led", HTTP_POST, hLed);
  server.on("/api/pins", HTTP_ANY, hPins);
  server.on("/api/wifi", HTTP_POST, hWifi);
  server.on("/api/bt", HTTP_POST, hBt);
  server.on("/api/pw", HTTP_POST, hPw);
  server.on("/api/sys", HTTP_POST, hSys);
  server.on("/api/term", HTTP_POST, hTerm);
  server.onNotFound(hNotFound);
  server.begin();
  xTaskCreate(webTask, "web", 10240, NULL, 1, NULL);
}
