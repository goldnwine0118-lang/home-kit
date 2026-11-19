# Progress
## Plan status (F-ids from docs/PLAN.md)
- [~] **F1** Core + drivers + tests: PARTIAL. Code and 30 unit tests done (Registry, state, scheduler, persist, mock/HA/ESP drivers against fakes); `HaDriver`/`EspDriver` never run against real Home Assistant or hardware (see F6).
- [x] **F3** Firmware: written (`firmware/esp32/main.cpp` + `platformio.ini`; `firmware/esphome/ac-bridge.yaml`). Neither has been compiled or flashed; the YAML only parses.
- [x] **F4** PWA: manifest, placeholder SVG icons, shell-only service worker, install prompt, offline banner + queued commands. Checked in Chromium (offline reload works); iOS needs a PNG icon.
- [ ] F2, F5, F6 not marked here.

## Done
- Core: types (+Capabilities, optional sleep), pure mergeState/normalizeState/statesEqual, shadow state, registry (get by id), scheduler; drivers mock (150ms latency, feedback)/ha/esp. 12 tests pass (state.test: mergeState, registry.test: the rest).
- Setup: CRUD for connections (transport + driverId) and devices (brand preset from core/presets.ts); persisted at localStorage "ac-remote:v1" with versioned migrations (legacy keys migrate to v1).
- UI: Zustand store (optimistic + 400ms debounced send + rollback), mobile dark Remote (Tailwind). Setup/Schedule still inline-styled.
- ESPHome firmware (GPIO4 IR out, GPIO14 IR in, api encryption, OTA, daikin example) + docs/LEARN.md for capturing unsupported remotes.
- HaDriver: subscribe_entities, climate services, mode/fan/swing maps, backoff reconnect (3 tests with a fake WebSocket).
- ESP32 firmware `firmware/esp32/main.cpp` (IRremoteESP8266 IRac, WiFiManager AP, mDNS ac-bridge, POST /ac, GET /status) + new `EspDriver` for it (no feedback; state = last sent).
- Scheduler: rules (days/time/patch), 30s tick, catch-up <=5 min, idempotent; scenes run serially with 300 ms gap; persisted schema v2.
- PWA: manifest, placeholder SVG icons, shell-only service worker, install prompt, offline banner + queued commands.
- Reliability: Registry write retry 2x, toast on failure, optimistic rollback, sanitizePatch guard, confirm before "All off".
## Unverified / open
- `firmware/esp32/main.cpp` has never been compiled or flashed (PlatformIO toolchain download is blocked in the sandbox); library versions are pinned in platformio.ini from memory.
- Offline queue only covers UI taps; schedule/scene sends while offline fail with a toast. Icons are SVG only (iOS needs PNG apple-touch-icon).
- Schedule "last fired" is in memory: a reload within 5 min can refire a slot (harmless unless you changed state manually since).
- `HaDriver` untested against a real HA (subscribe_entities `entity_ids` filter and diff format from docs only); firmware YAML never compiled; `EspDriver` untested on hardware (ESPHome web_server climate REST + CORS).
- HA: Setup has a "Find climate entities" button (get_states); eco/sleep go through HA preset_mode; quiet/turbo fan levels are skipped. Brand presets (cooling-only by default; per-device "reverse-cycle" adds heat) are approximate, not verified per model; eco/sleep presets are data only except on HA, where they set preset_mode (the IR firmware ignores them).
- Scheduler only fires while the app is open (a PWA cannot run in the background).
- UI smoke-tested in Chromium with the mock driver only (connect, power, temp, mode, add schedule); HA/ESP paths not exercised in the UI.
