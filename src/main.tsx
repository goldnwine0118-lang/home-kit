import "./index.css";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { store, useStore } from "./store";
import { Setup } from "./ui/Setup";
import { DeviceList } from "./ui/DeviceList";
import { Remote } from "./ui/Remote";
import { Schedule } from "./ui/Schedule";

function App() {
  const { config, devices, error } = useStore();
  const [sel, setSel] = useState<string>();
  const [tab, setTab] = useState<"remote" | "schedule">("remote");
  if (!config) return <Setup />;
  const device = devices.find((d) => d.id === sel) ?? devices[0];
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: 16, fontFamily: "system-ui" }}>
      {error && <p role="alert" style={{ color: "crimson" }}>{error}</p>}
      <DeviceList devices={devices} selected={device?.id} onSelect={setSel} />
      <nav style={{ display: "flex", gap: 8, margin: "12px 0" }}>
        <button disabled={tab === "remote"} onClick={() => setTab("remote")}>Remote</button>
        <button disabled={tab === "schedule"} onClick={() => setTab("schedule")}>Schedule</button>
        <button onClick={() => store.reset()} style={{ marginLeft: "auto" }}>Setup</button>
      </nav>
      {device && (tab === "remote" ? <Remote device={device} /> : <Schedule device={device} />)}
    </main>
  );
}

store.init();
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
