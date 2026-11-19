# Progress
## Done
- Core: types (+Capabilities), pure mergeState, shadow state, registry (get by id), scheduler; drivers mock (150ms latency, feedback)/ha/esp. 12 tests pass (state.test: mergeState, registry.test: the rest).
- Setup: CRUD for connections (transport + driverId) and devices (brand preset from core/presets.ts); persisted at localStorage "ac-remote:v1" with versioned migrations (legacy keys migrate to v1).
- UI: Zustand store (optimistic + 400ms debounced send + rollback), mobile dark Remote (Tailwind). Setup/Schedule still inline-styled.
- ESPHome firmware draft.
## Unverified / open
- `HaDriver` untested against a real HA; `EspDriver` untested on hardware (ESPHome web_server climate REST + CORS).
- HA devices must be added by hand (entity id); no discovery UI. Brand presets are approximate, not verified per model.
- No service worker or icons yet (manifest only).
- Scheduler only fires while app is open.
- UI smoke-tested in Chromium with the mock driver only (connect, power, temp, mode, add schedule); HA/ESP paths not exercised in the UI.
