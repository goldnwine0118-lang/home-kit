// Libs: IRremoteESP8266 2.8.6, WiFiManager (tzapu) 2.0.17, ArduinoJson 7.0.4, arduino-esp32 core via PlatformIO espressif32@6.5.0
#include <Arduino.h>
#include <ArduinoJson.h>
#include <ESPmDNS.h>
#include <IRac.h>
#include <IRremoteESP8266.h>
#include <IRutils.h>
#include <WebServer.h>
#include <WiFi.h>
#include <WiFiManager.h>

static const uint16_t kIrLed = 4;          // IR LED via transistor on GPIO4
static const char *kHost = "ac-bridge";    // reachable as http://ac-bridge.local
static const float kMinTemp = 16, kMaxTemp = 30;

IRac ac(kIrLed);  // all protocol encoding lives in the library; we only fill `ac.next`
WebServer server(80);

// What we last transmitted. The AC never reports back, so /status is this, not the real unit.
struct Last {
  String protocol = "";
  bool power = false;
  String mode = "cool";
  float temp = 24;
  String fan = "auto";
  String swing = "off";
} last;

static void cors() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
  server.sendHeader("Access-Control-Allow-Private-Network", "true");  // PWA on https -> LAN device
}

static void reply(int code, const JsonDocument &doc) {
  String out;
  serializeJson(doc, out);
  cors();
  server.send(code, "application/json", out);
}

static void fail(int code, const char *msg) {
  JsonDocument d;
  d["error"] = msg;
  reply(code, d);
}

static void fillStatus(JsonDocument &d) {
  d["protocol"] = last.protocol;
  d["power"] = last.power;
  d["mode"] = last.mode;
  d["temp"] = last.temp;
  d["fan"] = last.fan;
  d["swing"] = last.swing;
  d["feedback"] = false;
}

static bool oneOf(const String &v, std::initializer_list<const char *> list) {
  for (const char *s : list)
    if (v == s) return true;
  return false;
}

static void handlePreflight() {
  cors();
  server.send(204);
}

static void handleStatus() {
  JsonDocument d;
  fillStatus(d);
  reply(200, d);
}

// POST /ac  {protocol, power, mode, temp, fan, swing}
static void handleAc() {
  JsonDocument in;
  if (deserializeJson(in, server.arg("plain"))) return fail(400, "invalid json");

  String protocol = in["protocol"] | "";
  decode_type_t proto = strToDecodeType(protocol.c_str());
  if (proto == decode_type_t::UNKNOWN || !IRac::isProtocolSupported(proto)) return fail(400, "unsupported protocol");
  if (!in["power"].is<bool>()) return fail(400, "power must be boolean");

  float temp = in["temp"] | 24.0f;
  if (!(temp >= kMinTemp && temp <= kMaxTemp)) return fail(400, "temp out of range");  // also rejects NaN
  String mode = in["mode"] | "cool", fan = in["fan"] | "auto", swing = in["swing"] | "off";
  if (!oneOf(mode, {"auto", "cool", "heat", "dry", "fan"})) return fail(400, "bad mode");
  if (!oneOf(fan, {"auto", "low", "medium", "high"})) return fail(400, "bad fan");
  if (!oneOf(swing, {"off", "vertical", "horizontal", "both"})) return fail(400, "bad swing");

  ac.next.protocol = proto;
  ac.next.power = in["power"].as<bool>();
  ac.next.celsius = true;
  ac.next.degrees = temp;
  ac.next.mode = mode == "cool"  ? stdAc::opmode_t::kCool
                 : mode == "heat" ? stdAc::opmode_t::kHeat
                 : mode == "dry"  ? stdAc::opmode_t::kDry
                 : mode == "fan"  ? stdAc::opmode_t::kFan
                                  : stdAc::opmode_t::kAuto;
  ac.next.fanspeed = fan == "low"      ? stdAc::fanspeed_t::kLow
                     : fan == "medium" ? stdAc::fanspeed_t::kMedium
                     : fan == "high"   ? stdAc::fanspeed_t::kHigh
                                       : stdAc::fanspeed_t::kAuto;
  ac.next.swingv = (swing == "vertical" || swing == "both") ? stdAc::swingv_t::kAuto : stdAc::swingv_t::kOff;
  ac.next.swingh = (swing == "horizontal" || swing == "both") ? stdAc::swingh_t::kAuto : stdAc::swingh_t::kOff;

  if (!ac.sendAc()) return fail(500, "send failed");
  last = {protocol, ac.next.power, mode, temp, fan, swing};

  JsonDocument d;
  fillStatus(d);
  reply(200, d);
}

void setup() {
  Serial.begin(115200);
  WiFiManager wm;  // no saved wifi -> opens AP "ac-bridge-setup" with a config portal
  wm.setConfigPortalTimeout(180);
  if (!wm.autoConnect("ac-bridge-setup")) ESP.restart();

  if (MDNS.begin(kHost)) MDNS.addService("http", "tcp", 80);

  server.on("/ac", HTTP_POST, handleAc);
  server.on("/ac", HTTP_OPTIONS, handlePreflight);
  server.on("/status", HTTP_GET, handleStatus);
  server.begin();
}

void loop() { server.handleClient(); }
