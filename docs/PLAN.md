# Plan
Architecture: `PWA (React+TS) → Registry → Driver (HA | ESP | Mock)`, with shadow state and a client-side scheduler.

1. Core + drivers + tests (done)
2. UI: setup, device list, remote, schedule (done, unverified in a browser)
3. ESPHome firmware for the IR bridge (draft)
4. PWA: service worker + icons, offline shell
5. Reliable schedules: push to HA automations / ESPHome `time` triggers
6. Real-hardware verification of `HaDriver` and `EspDriver`
