import type { DeviceState } from "../core/types";
import { useStore } from "../store";

const seg = (active: boolean) =>
  `min-h-12 flex-1 rounded-xl px-3 text-sm font-medium capitalize transition-colors active:scale-95 ${
    active ? "bg-sky-500 text-white" : "bg-slate-800 text-slate-300 hover:bg-slate-700"
  }`;

function Row<T extends string>({
  label,
  items,
  value,
  onPick,
}: {
  label: string;
  items: T[];
  value?: T;
  onPick: (v: T) => void;
}) {
  if (!items.length) return null;
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-2">
      {items.map((it) => (
        <button
          key={it}
          role="radio"
          aria-checked={value === it}
          onClick={() => onPick(it)}
          className={seg(value === it)}
        >
          {it}
        </button>
      ))}
    </div>
  );
}

export function Remote() {
  const id = useStore((s) => s.activeId);
  const st: DeviceState = useStore((s) => (id ? s.states[id] : undefined)) ?? {};
  const pending = useStore((s) => (id ? s.pending[id] : false));
  const device = useStore((s) => s.devices.find((d) => d.id === id));
  const caps = useStore((s) => s.capsFor(id));
  const send = useStore((s) => s.send);
  if (!device) return null;

  const { min, max, step } = caps.temp;
  const temp = st.targetTemp ?? 24;
  const on = !!st.on;
  const togglePower = () =>
    send(
      on
        ? { on: false }
        : st.mode && st.mode !== "off"
          ? { on: true }
          : { mode: caps.modes.find((m) => m !== "off") ?? "auto" },
    );
  const stepBtn =
    "h-16 w-16 shrink-0 rounded-full bg-slate-800 text-3xl font-light text-slate-100 active:scale-95 disabled:opacity-30";

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-5">
      <header className="flex items-center justify-between gap-2">
        <h2 className="truncate text-lg font-semibold">{device.name}</h2>
        <div className="flex items-center gap-2">
          {pending && (
            <span className="text-xs text-slate-400" aria-live="polite">
              sending…
            </span>
          )}
          {!caps.feedback && (
            <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-300">
              IR: no feedback
            </span>
          )}
        </div>
      </header>

      <button
        onClick={togglePower}
        aria-pressed={on}
        className={`min-h-24 w-full rounded-3xl text-2xl font-bold tracking-wide transition-colors active:scale-[0.98] ${
          on ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-slate-300"
        }`}
      >
        {on ? "ON" : "OFF"}
      </button>

      <div className={`flex items-center justify-between transition-opacity ${on ? "" : "opacity-50"}`}>
        <button
          aria-label="Cooler"
          className={stepBtn}
          disabled={temp <= min}
          onClick={() => send({ targetTemp: temp - step })}
        >
          −
        </button>
        <output className="text-[64px] font-semibold leading-none tabular-nums">{temp}°</output>
        <button
          aria-label="Warmer"
          className={stepBtn}
          disabled={temp >= max}
          onClick={() => send({ targetTemp: temp + step })}
        >
          +
        </button>
      </div>
      {st.currentTemp !== undefined && (
        <p className="-mt-3 text-center text-sm text-slate-400">Room {st.currentTemp}°</p>
      )}

      <Row
        label="Mode"
        items={caps.modes.filter((m) => m !== "off")}
        value={st.mode}
        onPick={(mode) => send({ mode })}
      />
      <Row label="Fan" items={caps.fans} value={st.fan} onPick={(fan) => send({ fan })} />
      <Row label="Swing" items={caps.swings} value={st.swing} onPick={(swing) => send({ swing })} />
    </section>
  );
}
