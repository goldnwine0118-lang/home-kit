import "./index.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { useStore } from "./store";
import { Setup } from "./ui/Setup";
import { DeviceList } from "./ui/DeviceList";
import { Remote } from "./ui/Remote";
import { AllOffButton, Schedule } from "./ui/Schedule";
import { Toasts } from "./ui/Toasts";
import { InstallPrompt } from "./ui/InstallPrompt";

function App() {
  const error = useStore((s) => s.error);
  const online = useStore((s) => s.online);
  const devices = useStore((s) => s.devices);
  const activeId = useStore((s) => s.activeId);
  const [tab, setTab] = useState<"remote" | "schedule" | "setup">("setup");
  // Land on Remote once saved config has loaded, if there is anything to control.
  useEffect(() => {
    void useStore
      .getState()
      .init()
      .then(() => {
        if (useStore.getState().devices.length) setTab("remote");
      });
  }, []);
  const view = devices.length ? tab : "setup";
  const device = devices.find((d) => d.id === activeId);
  const tabBtn = (t: typeof tab) =>
    `min-h-12 flex-1 rounded-xl text-sm ${view === t ? "bg-slate-700 text-white" : "bg-slate-900 text-slate-400"}`;
  return (
    <main className="mx-auto min-h-dvh max-w-md p-4">
      {!online && (
        <p role="status" className="mb-3 rounded-xl bg-amber-500/15 p-3 text-sm text-amber-300">
          offline, perintah ditunda
        </p>
      )}
      <InstallPrompt />
      {error && (
        <p role="alert" className="mb-3 rounded-xl bg-red-500/15 p-3 text-sm text-red-300">
          {error}
        </p>
      )}
      <nav className="mb-4 flex gap-2">
        <button className={tabBtn("remote")} onClick={() => setTab("remote")} disabled={!devices.length}>
          Remote
        </button>
        <button className={tabBtn("schedule")} onClick={() => setTab("schedule")} disabled={!devices.length}>
          Schedule
        </button>
        <button className={tabBtn("setup")} onClick={() => setTab("setup")}>
          Setup
        </button>
      </nav>
      {view === "remote" && <DeviceList />}
      {view === "remote" && device && <Remote />}
      {view === "schedule" && <Schedule />}
      {view === "remote" && device && (
        <div className="mx-auto mt-6 max-w-md">
          <AllOffButton />
        </div>
      )}
      <Toasts />
      {view === "setup" && <Setup />}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Offline shell. Production only; the worker never touches cross-origin/API requests.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
