# Progress
## Done
- Core: types, shadow state, registry, scheduler; drivers mock/ha/esp. 6 unit tests pass.
- UI scaffold (Setup, DeviceList, Remote, Schedule) + store.
- ESPHome firmware draft.
## Unverified / open
- `HaDriver` untested against a real HA; `EspDriver` untested on hardware (ESPHome web_server climate REST + CORS).
- No service worker or icons yet (manifest only).
- Scheduler only fires while app is open.
- UI smoke-tested in Chromium with the mock driver only (connect, power, temp, mode, add schedule); HA/ESP paths not exercised in the UI.
