import { useState } from "react";
import type { Rule, Scene } from "../core/scheduler";
import type { DeviceState } from "../core/types";
import { useStore } from "../store";

type Mode = NonNullable<DeviceState["mode"]>;
type Fan = NonNullable<DeviceState["fan"]>;
type Swing = NonNullable<DeviceState["swing"]>;
interface Draft {
  power: "" | "on" | "off";
  mode: "" | Mode;
  temp: string;
  fan: "" | Fan;
  swing: "" | Swing;
}
const EMPTY: Draft = { power: "off", mode: "", temp: "", fan: "", swing: "" };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const input = "min-h-12 w-full rounded-xl bg-slate-900 px-3 text-slate-100";
const btn = "min-h-12 rounded-xl px-4 text-sm font-medium";
const label = "grid gap-1 text-sm text-slate-300";

function toPatch(d: Draft): Partial<DeviceState> {
  const p: Partial<DeviceState> = {};
  if (d.power) p.on = d.power === "on";
  if (d.mode) p.mode = d.mode;
  if (d.temp !== "" && Number.isFinite(Number(d.temp))) p.targetTemp = Number(d.temp);
  if (d.fan) p.fan = d.fan;
  if (d.swing) p.swing = d.swing;
  return p;
}

export function patchLabel(p: Partial<DeviceState>): string {
  const bits: string[] = [];
  if (p.on !== undefined) bits.push(p.on ? "on" : "off");
  if (p.mode) bits.push(p.mode);
  if (p.targetTemp !== undefined) bits.push(`${p.targetTemp}°`);
  if (p.fan) bits.push(`fan ${p.fan}`);
  if (p.swing) bits.push(`swing ${p.swing}`);
  return bits.join(" · ") || "nothing";
}

function PatchEditor({ deviceId, value, onChange }: { deviceId: string; value: Draft; onChange: (d: Draft) => void }) {
  const caps = useStore((s) => s.capsFor(deviceId));
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className={label}>
        Power
        <select className={input} value={value.power} onChange={(e) => set("power", e.target.value as Draft["power"])}>
          <option value="">(keep)</option>
          <option value="on">On</option>
          <option value="off">Off</option>
        </select>
      </label>
      <label className={label}>
        Mode
        <select className={input} value={value.mode} onChange={(e) => set("mode", e.target.value as Draft["mode"])}>
          <option value="">(keep)</option>
          {caps.modes
            .filter((m) => m !== "off")
            .map((m) => (
              <option key={m}>{m}</option>
            ))}
        </select>
      </label>
      <label className={label}>
        Temp
        <input
          className={input}
          type="number"
          inputMode="decimal"
          value={value.temp}
          min={caps.temp.min}
          max={caps.temp.max}
          step={caps.temp.step}
          placeholder="(keep)"
          onChange={(e) => set("temp", e.target.value)}
        />
      </label>
      <label className={label}>
        Fan
        <select className={input} value={value.fan} onChange={(e) => set("fan", e.target.value as Draft["fan"])}>
          <option value="">(keep)</option>
          {caps.fans.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** Used by main.tsx too: asks first, then turns everything off one device at a time. */
export function AllOffButton() {
  const devices = useStore((s) => s.devices);
  const allOff = useStore((s) => s.allOff);
  if (!devices.length) return null;
  return (
    <button
      className={`${btn} w-full bg-red-500/20 text-red-300`}
      onClick={() => window.confirm(`Turn off all ${devices.length} device(s)?`) && void allOff()}
    >
      All off
    </button>
  );
}

function RuleSection() {
  const devices = useStore((s) => s.devices);
  const rules = useStore((s) => s.rules);
  const saveRules = useStore((s) => s.saveRules);
  const [deviceId, setDeviceId] = useState("");
  const [days, setDays] = useState<number[]>([]);
  const [time, setTime] = useState("22:00");
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const dev = devices.some((d) => d.id === deviceId) ? deviceId : (devices[0]?.id ?? "");
  const name = (id: string) => devices.find((d) => d.id === id)?.name ?? id;
  const patch = toPatch(draft);

  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold">Schedule</h2>
      <p className="text-xs text-slate-400">
        Runs while this app is open; a slot missed up to 5 min ago still fires when you come back. Same state is never
        resent.
      </p>
      <ul className="grid gap-2">
        {rules.map((r) => (
          <li key={r.id} className="flex items-center gap-2 rounded-xl bg-slate-900 p-2 pl-4">
            <label className="flex min-h-12 flex-1 items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={r.enabled !== false}
                onChange={() =>
                  saveRules(rules.map((x) => (x.id === r.id ? { ...x, enabled: x.enabled === false } : x)))
                }
              />
              <span>
                {r.time} · {r.days.length ? r.days.map((d) => DAYS[d]).join(",") : "daily"} · {name(r.deviceId)} ·{" "}
                {patchLabel(r.patch)}
              </span>
            </label>
            <button
              className={`${btn} bg-red-500/20 text-red-300`}
              aria-label="Delete rule"
              onClick={() => saveRules(rules.filter((x) => x.id !== r.id))}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="grid gap-3 rounded-2xl bg-slate-900/50 p-3">
        <label className={label}>
          Device
          <select className={input} value={dev} onChange={(e) => setDeviceId(e.target.value)}>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Days">
          {DAYS.map((n, i) => (
            <button
              key={n}
              aria-pressed={days.includes(i)}
              className={`min-h-12 min-w-12 flex-1 rounded-xl text-xs ${days.includes(i) ? "bg-sky-500 text-white" : "bg-slate-800 text-slate-300"}`}
              onClick={() => setDays(days.includes(i) ? days.filter((d) => d !== i) : [...days, i])}
            >
              {n}
            </button>
          ))}
        </div>
        <label className={label}>
          Time
          <input className={input} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        {dev && <PatchEditor deviceId={dev} value={draft} onChange={setDraft} />}
        <button
          className={`${btn} bg-sky-500 text-white disabled:opacity-40`}
          disabled={!dev || !time || !Object.keys(patch).length}
          onClick={() =>
            saveRules([...rules, { id: crypto.randomUUID(), deviceId: dev, days, time, patch, enabled: true }])
          }
        >
          Add rule
        </button>
      </div>
    </section>
  );
}

function SceneSection() {
  const devices = useStore((s) => s.devices);
  const scenes = useStore((s) => s.scenes);
  const saveScenes = useStore((s) => s.saveScenes);
  const runScene = useStore((s) => s.runScene);
  const [name, setName] = useState("");
  const [steps, setSteps] = useState<Scene["steps"]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const dev = devices.some((d) => d.id === deviceId) ? deviceId : (devices[0]?.id ?? "");
  const dname = (id: string) => devices.find((d) => d.id === id)?.name ?? id;
  const patch = toPatch(draft);

  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold">Scenes</h2>
      <p className="text-xs text-slate-400">Steps run one after another with a 300 ms pause (IR is half-duplex).</p>
      <ul className="grid gap-2">
        {scenes.map((sc) => (
          <li key={sc.id} className="flex items-center gap-2 rounded-xl bg-slate-900 p-2 pl-4">
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">{sc.name}</p>
              <p className="truncate text-xs text-slate-400">
                {sc.steps.map((s) => `${dname(s.deviceId)}: ${patchLabel(s.patch)}`).join(" → ")}
              </p>
            </div>
            <button className={`${btn} bg-emerald-500 text-slate-950`} onClick={() => void runScene(sc)}>
              Run
            </button>
            <button
              className={`${btn} bg-red-500/20 text-red-300`}
              aria-label={`Delete ${sc.name}`}
              onClick={() => saveScenes(scenes.filter((x) => x.id !== sc.id))}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="grid gap-3 rounded-2xl bg-slate-900/50 p-3">
        <label className={label}>
          Scene name
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Bedtime" />
        </label>
        {steps.length > 0 && (
          <ol className="grid gap-1 text-sm">
            {steps.map((s, i) => (
              <li key={i} className="flex items-center justify-between rounded-lg bg-slate-900 px-3 py-2">
                {i + 1}. {dname(s.deviceId)}: {patchLabel(s.patch)}
                <button
                  className="min-h-12 min-w-12 text-red-300"
                  aria-label={`Remove step ${i + 1}`}
                  onClick={() => setSteps(steps.filter((_, j) => j !== i))}
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
        )}
        <label className={label}>
          Step device
          <select className={input} value={dev} onChange={(e) => setDeviceId(e.target.value)}>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        {dev && <PatchEditor deviceId={dev} value={draft} onChange={setDraft} />}
        <button
          className={`${btn} bg-slate-800`}
          disabled={!dev || !Object.keys(patch).length}
          onClick={() => setSteps([...steps, { deviceId: dev, patch }])}
        >
          Add step
        </button>
        <button
          className={`${btn} bg-sky-500 text-white disabled:opacity-40`}
          disabled={!name.trim() || !steps.length}
          onClick={() => {
            saveScenes([...scenes, { id: crypto.randomUUID(), name: name.trim(), steps }]);
            setName("");
            setSteps([]);
          }}
        >
          Save scene
        </button>
      </div>
    </section>
  );
}

export function Schedule() {
  return (
    <div className="grid gap-8">
      <AllOffButton />
      <RuleSection />
      <SceneSection />
    </div>
  );
}
