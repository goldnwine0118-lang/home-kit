# Progress
## Done
- Core: types (+Capabilities), pure mergeState, shadow state, registry (get by id), scheduler; drivers mock (150ms latency, feedback)/ha/esp. 12 tests pass (state.test: mergeState, registry.test: the rest).
- UI: Zustand store (optimistic + 400ms debounced send + rollback), mobile dark Remote (Tailwind). Setup/Schedule still inline-styled.
- ESPHome firmware draft.
## Unverified / open
- `HaDriver` untested against a real HA; `EspDriver` untested on hardware (ESPHome web_server climate REST + CORS).
- No service worker or icons yet (manifest only).
- Scheduler only fires while app is open.
- UI smoke-tested in Chromium with the mock driver only (connect, power, temp, mode, add schedule); HA/ESP paths not exercised in the UI.
