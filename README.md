# AC Remote

PWA (React + TypeScript + Vite) to control an air conditioner through swappable drivers: Home Assistant, an ESP32 IR bridge, or a mock for development. See `CLAUDE.md` for the layout and `docs/` for the plan and progress.

## Run

`npm i && npm run dev` (also `npm test`, `npm run typecheck`, `npm run build`)

## Connect Home Assistant

1. In Home Assistant, click your profile name (bottom left) → **Security** tab → **Long-lived access tokens** → **Create**. Copy the token; it is shown only once.
2. In the app: **Setup** → Connections → transport **Home Assistant**, URL such as `http://homeassistant.local:8123`, paste the token → **Add connection**.
3. Under Devices, pick that connection and press **Find climate entities**.

The token is stored only in this browser's localStorage (key `ac-remote:v1`). Never commit it.
