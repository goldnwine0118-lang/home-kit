# Plan
Architecture: `PWA (React+TS) → Registry → Driver (HA | ESP | Mock)`, with shadow state and a client-side scheduler.

| Phase | Name | Main output |
|---|---|---|
| F1 | Core logic | `types.ts`, `state.ts`, `registry.ts`, `mock.ts`, tests |
| F2 | UI remote | `store.ts`, `Remote.tsx`, wiring App |
| F3 | Device manager | `presets.ts`, `DeviceList.tsx`, `Setup.tsx`, persist |
| F4 | Home Assistant adapter | `drivers/ha.ts` |
| F5 | ESPHome firmware + IR learning | `ac-bridge.yaml`, `LEARN.md` |
| F6 | Standalone ESP32 bridge (optional) | `main.cpp` (IRac), `drivers/esp.ts` |
| F7 | Scheduler & scenes | `scheduler.ts`, `Schedule.tsx`, tests |
| F8 | PWA offline | manifest, service worker, install prompt |
| F9 | Hardening & build | retry, rollback, toast, build, deploy |

Status per phase is tracked in `docs/PROGRESS.md`.
