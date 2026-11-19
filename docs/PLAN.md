# Plan
Architecture: `PWA (React+TS) → Registry → Driver (HA | ESP | Mock)`, with shadow state and a client-side scheduler.

- **F1** Core + drivers + tests
- **F2** UI: setup, device list, remote, schedule
- **F3** Firmware for the IR bridge (`firmware/esp32` PlatformIO, `firmware/esphome` YAML)
- **F4** PWA: service worker, icons, offline shell
- **F5** Reliable schedules: push to HA automations / ESPHome `time` triggers
- **F6** Real-hardware verification of `HaDriver` and `EspDriver`

Status is tracked in `docs/PROGRESS.md`.
