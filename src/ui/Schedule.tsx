import { useState } from "react";
import type { Device } from "../core/types";
import { useStore } from "../store";

export function Schedule({ device }: { device: Device }) {
  const schedules = useStore((s) => s.schedules);
  const saveSchedules = useStore((s) => s.saveSchedules);
  const [time, setTime] = useState("22:00");
  const [mode, setMode] = useState<"off" | "cool">("off");
  const [temp, setTemp] = useState(24);
  const add = () =>
    saveSchedules([...schedules, {
      id: crypto.randomUUID(), deviceId: device.id, time, enabled: true,
      command: mode === "off" ? { kind: "climate", mode: "off" } : { kind: "climate", mode: "cool", targetTemp: temp },
    }]);
  return (
    <section>
      <h2>Schedule</h2>
      <p><small>Runs only while this app is open. For reliable timers, create the automation in Home Assistant or ESPHome.</small></p>
      <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      <select value={mode} onChange={(e) => setMode(e.target.value as "off" | "cool")}><option value="off">Turn off</option><option value="cool">Cool to…</option></select>
      {mode === "cool" && <input type="number" value={temp} min={16} max={30} onChange={(e) => setTemp(Number(e.target.value))} />}
      <button onClick={add}>Add</button>
      <ul>
        {schedules.filter((s) => s.deviceId === device.id).map((s) => (
          <li key={s.id}>
            <label><input type="checkbox" checked={s.enabled} onChange={() => saveSchedules(schedules.map((x) => x.id === s.id ? { ...x, enabled: !x.enabled } : x))} /> {s.time} — {s.command.kind === "climate" ? (s.command.mode === "off" ? "off" : `cool ${s.command.targetTemp}°`) : s.command.kind}</label>
            <button onClick={() => saveSchedules(schedules.filter((x) => x.id !== s.id))}>✕</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
