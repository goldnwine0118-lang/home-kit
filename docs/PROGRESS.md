# Progress
## Plan status (phases from docs/PLAN.md)
- [~] **F1** Core logic: PARTIAL. All files and 30 unit tests exist and pass, but on this repo's own type model (`Capabilities`/`DeviceState`), not the `AcCaps`/`AcState` model of the pasted files; only their extras were ported (`normalizeState`, `statesEqual`, `sleep`).
- [x] **F2** UI remote: `store.ts` (Zustand), `Remote.tsx`, App wiring. Checked in Chromium with the mock driver only.
- [x] **F3** Device manager: `presets.ts`, `DeviceList.tsx`, `Setup.tsx`, persist (`ac-remote:v1`, versioned migrations). Browser-checked CRUD, reload persistence and migration.
- [x] **F4** Home Assistant adapter: `drivers/ha.ts` (subscribe_entities, services, backoff, discovery dropdown). Tested against a fake WebSocket and a mocked HA in Chromium; NOT run against a real Home Assistant. `npm run ha:smoke` (scripts/ha-smoke.ts) is ready for that; it passes against a throwaway fake HA server, including bad-token and unreachable cases. The pasted `haSubscribe` fix does not apply (no such function here).
- [x] **F5** ESPHome firmware + learning: `firmware/esphome/ac-bridge.yaml` (your final config) and `docs/LEARN.md`. YAML only parses; never compiled or flashed.
- [x] **F6** Standalone ESP32 bridge (optional): `firmware/esp32/main.cpp` (IRac) + `drivers/esp.ts`. `main.cpp` never compiled or flashed; driver tested against a fake fetch.
- [x] **F7** Scheduler & scenes: `scheduler.ts`, `Schedule.tsx`, 4 scheduler tests, schema v2.
- [x] **F8** PWA offline: manifest, placeholder SVG icons, shell-only service worker, install prompt, offline banner + queued commands. Offline reload checked in Chromium; iOS needs a PNG icon.
- [~] **F9** Hardening & build: retry 2x, rollback, toasts, temp guard, all-off confirm, `npm run build` done. Deploy NOT done.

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
