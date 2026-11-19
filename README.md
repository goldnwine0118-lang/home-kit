# AC Remote

PWA (React + TypeScript + Vite) to control an air conditioner through swappable drivers: Home Assistant, an ESP32 IR bridge, or a mock for development. See `CLAUDE.md` for the layout and `docs/` for the plan and progress.

## Run

`npm i && npm run dev` (also `npm test`, `npm run typecheck`, `npm run build`)

## Connect Home Assistant

1. In Home Assistant, click your profile name (bottom left) → **Security** tab → **Long-lived access tokens** → **Create**. Copy the token; it is shown only once.
2. In the app: **Setup** → Connections → transport **Home Assistant**, URL such as `http://homeassistant.local:8123`, paste the token → **Add connection**.
3. Under Devices, pick that connection and press **Find climate entities**.

Prefer the console? On the app's page run `localStorage.setItem('ac-remote:ha', JSON.stringify({url: 'http://homeassistant.local:8123', token: '<your token>'}))` and reload: it is imported as the connection `ha` and that key is removed.

### Test against your real Home Assistant (no browser)

`HA_URL=http://homeassistant.local:8123 HA_TOKEN=<token> npm run ha:smoke` connects, authenticates, subscribes and lists the climate entities with their capabilities (read-only). Add `HA_ENTITY=climate.ac_kamar` to read its mapped state, and `HA_SET=24` to also set the target temperature and confirm Home Assistant pushes the change back (this really changes the setpoint). Needs Node 22+. The token is never printed.

The token is stored only in this browser's localStorage (key `ac-remote:v1`). Never commit it.
