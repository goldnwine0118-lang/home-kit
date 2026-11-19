F1 core: state.ts (mergeState clamp+validate), registry.ts, drivers/mock.ts, tests
F2 ui: Remote.tsx (power, temp ±, mode, fan, swing) + store.ts, mobile-first
F3 devices: DeviceList + Setup (add/edit/delete), persist localStorage
F4 ha adapter: drivers/ha.ts (HA WebSocket, climate.* services, entity mapping)
F5 firmware: esphome yaml + learning flow (raw/pronto capture & replay)
F6 esp adapter: REST bridge + firmware IRac (Track B, opsional)
F7 scheduler: on/off timer, weekly schedule, scene multi-AC
F8 pwa: manifest, service worker, offline shell, install prompt
F9 hardening: error/retry/optimistic-rollback, build, deploy
