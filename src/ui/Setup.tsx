import { useState } from "react";
import { useStore, type SetupConfig } from "../store";

export function Setup() {
  const [driver, setDriver] = useState<SetupConfig["driver"]>("mock");
  const [url, setUrl] = useState("ws://homeassistant.local:8123/api/websocket");
  const [token, setToken] = useState("");
  const [baseUrl, setBaseUrl] = useState("http://ac-bridge.local");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void useStore.getState().configure(driver === "ha" ? { driver, url, token } : driver === "esp" ? { driver, baseUrl } : { driver });
  };
  return (
    <form onSubmit={submit} style={{ maxWidth: 480, margin: "0 auto", padding: 16, display: "grid", gap: 8, fontFamily: "system-ui" }}>
      <h1>AC Remote setup</h1>
      <label>Backend
        <select value={driver} onChange={(e) => setDriver(e.target.value as SetupConfig["driver"])}>
          <option value="mock">Demo (mock)</option>
          <option value="esp">ESP32 bridge (ESPHome)</option>
          <option value="ha">Home Assistant</option>
        </select>
      </label>
      {driver === "esp" && <label>Bridge URL <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} /></label>}
      {driver === "ha" && (<>
        <label>WebSocket URL <input value={url} onChange={(e) => setUrl(e.target.value)} /></label>
        <label>Long-lived token <input type="password" value={token} onChange={(e) => setToken(e.target.value)} /></label>
        <small>The token is stored in this browser's localStorage only.</small>
      </>)}
      <button type="submit">Connect</button>
    </form>
  );
}
