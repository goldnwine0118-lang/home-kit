import { useState } from "react";
import type { Device, DeviceState } from "../core/types";
import { store, useStore } from "../store";

const MODES: NonNullable<DeviceState["mode"]>[] = ["cool", "heat", "dry", "fan", "auto"];
const FANS: NonNullable<DeviceState["fan"]>[] = ["auto", "low", "medium", "high"];

export function Remote({ device }: { device: Device }) {
  useStore();
  const [err, setErr] = useState<string>();
  const entry = store.registry.shadow.get(device.id);
  const st = entry?.state ?? {};
  const run = async (cmd: Parameters<typeof store.registry.send>[1]) => {
    setErr(undefined);
    try { await store.registry.send(device.id, cmd); } catch (e) { setErr(String(e)); }
  };
  const temp = st.targetTemp ?? 24;
  return (
    <section>
      <h2>{device.name}{entry?.pending ? " …" : ""}</h2>
      <button onClick={() => run({ kind: "power", on: !st.on })}>{st.on ? "Turn off" : "Turn on"}</button>
      <div style={{ fontSize: 48, margin: "12px 0" }}>
        <button onClick={() => run({ kind: "climate", targetTemp: temp - 1 })} aria-label="Cooler">−</button>
        {" "}{temp}°{" "}
        <button onClick={() => run({ kind: "climate", targetTemp: temp + 1 })} aria-label="Warmer">+</button>
      </div>
      {st.currentTemp !== undefined && <p>Room: {st.currentTemp}°</p>}
      <div>{MODES.map((m) => <button key={m} aria-pressed={st.mode === m} onClick={() => run({ kind: "climate", mode: m })}>{m}</button>)}</div>
      <div>{FANS.map((f) => <button key={f} aria-pressed={st.fan === f} onClick={() => run({ kind: "climate", fan: f })}>fan {f}</button>)}</div>
      {err && <p role="alert" style={{ color: "crimson" }}>{err}</p>}
    </section>
  );
}
