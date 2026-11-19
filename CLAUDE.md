# AC Remote

PWA (React + TS + Vite) to control an AC via swappable drivers.

## Layout
- `src/core/` – types (incl. `Driver` interface), `state.ts` (shadow state), `registry.ts` (routes commands to drivers), `scheduler.ts`.
- `src/drivers/` – `mock`, `ha` (Home Assistant WebSocket), `esp` (ESP32 IR bridge: POST /ac, GET /status; feedback:false).
- `src/ui/`, `src/store.ts`, `src/main.tsx` – React UI; `store.ts` wires registry + scheduler.
- `firmware/esp32/` – PlatformIO C++ bridge (IRremoteESP8266 `IRac`), what `EspDriver` talks to. `firmware/esphome/ac-bridge.yaml` – alternative ESPHome firmware (HA only).
- `public/sw.js` – app-shell cache only; never cache API/cross-origin requests.

## Rules
- UI never imports a driver directly except via `store.ts`.
- New backend = implement `Driver` in `src/drivers/`, add a test; core stays vendor-agnostic.
- Commands are optimistic: `Registry.send` patches shadow state, then confirms or rolls back.
- Anything that bypasses the UI (schedules, scenes) must go through `sanitizePatch`; writes retry 2x in `Registry.send`.
- Never commit tokens/secrets; HA token lives only in browser localStorage.

## Commands
`npm run dev` · `npm test` · `npm run typecheck` · `npm run build`

## Docs
Update `docs/PROGRESS.md` when finishing work; plan lives in `docs/PLAN.md`.
