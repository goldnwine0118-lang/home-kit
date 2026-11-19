import "./index.css";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { useStore } from "./store";
import { Setup } from "./ui/Setup";
import { DeviceList } from "./ui/DeviceList";
import { Remote } from "./ui/Remote";
import { Schedule } from "./ui/Schedule";

function App() {
  const config = useStore((s) => s.config);
  const error = useStore((s) => s.error);
  const devices = useStore((s) => s.devices);
  const activeId = useStore((s) => s.activeId);
  const reset = useStore((s) => s.reset);
  const [tab, setTab] = useState<"remote" | "schedule">("remote");
  if (!config) return <Setup />;
  const device = devices.find((d) => d.id === activeId);
  const tabBtn = (t: typeof tab) =>
    `min-h-12 flex-1 rounded-xl text-sm ${tab === t ? "bg-slate-700 text-white" : "bg-slate-900 text-slate-400"}`;
  return (
    <main className="mx-auto min-h-dvh max-w-md p-4">
      {error && <p role="alert" className="mb-3 rounded-xl bg-red-500/15 p-3 text-sm text-red-300">{error}</p>}
      <DeviceList />
      <nav className="mb-4 flex gap-2">
        <button className={tabBtn("remote")} onClick={() => setTab("remote")}>Remote</button>
        <button className={tabBtn("schedule")} onClick={() => setTab("schedule")}>Schedule</button>
        <button className="min-h-12 rounded-xl bg-slate-900 px-4 text-sm text-slate-400" onClick={reset}>Setup</button>
      </nav>
      {device && (tab === "remote" ? <Remote /> : <Schedule device={device} />)}
    </main>
  );
}

void useStore.getState().init();
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
