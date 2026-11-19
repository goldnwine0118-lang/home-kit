import { useState } from "react";
import { PRESETS, type BrandId } from "../core/presets";
import type { TransportConfig } from "../core/persist";
import type { Device } from "../core/types";
import { useStore } from "../store";
import { DeviceList } from "./DeviceList";

const input = "min-h-12 w-full rounded-xl bg-slate-900 px-3 text-slate-100 placeholder:text-slate-500";
const btn = "min-h-12 rounded-xl px-4 text-sm font-medium";
const label = "grid gap-1 text-sm text-slate-300";

const HINT = { mock: "demo", esp: "ESPHome climate id, e.g. ac", ha: "entity id, e.g. climate.living_room" } as const;

function TransportForm() {
  const transports = useStore((s) => s.transports);
  const saveTransport = useStore((s) => s.saveTransport);
  const removeTransport = useStore((s) => s.removeTransport);
  const [prev, setPrev] = useState<string>();
  const [t, setT] = useState<TransportConfig>({ id: "esp", kind: "esp", baseUrl: "http://ac-bridge.local" });
  const [err, setErr] = useState<string>();

  const kindChange = (kind: TransportConfig["kind"]) =>
    setT(
      kind === "ha"
        ? { id: "ha", kind, url: "ws://homeassistant.local:8123/api/websocket", token: "" }
        : kind === "esp"
          ? { id: "esp", kind, baseUrl: "http://ac-bridge.local" }
          : { id: "mock", kind },
    );

  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold">Connections</h2>
      <ul className="grid gap-2">
        {transports.map((x) => (
          <li key={x.id} className="flex items-center gap-2 rounded-xl bg-slate-900 p-2 pl-4">
            <span className="flex-1 truncate text-sm">
              {x.id} <span className="text-slate-400">({x.kind})</span>
            </span>
            <button
              className={`${btn} bg-slate-800`}
              onClick={() => {
                setT(x);
                setPrev(x.id);
                setErr(undefined);
              }}
            >
              Edit
            </button>
            <button
              className={`${btn} bg-red-500/20 text-red-300`}
              aria-label={`Delete ${x.id}`}
              onClick={() => setErr(removeTransport(x.id))}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form
        className="grid gap-3 rounded-2xl bg-slate-900/50 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          const r = saveTransport(t, prev);
          setErr(r);
          if (!r) setPrev(undefined);
        }}
      >
        <label className={label}>
          Transport
          <select
            className={input}
            value={t.kind}
            disabled={!!prev}
            onChange={(e) => kindChange(e.target.value as TransportConfig["kind"])}
          >
            <option value="esp">ESP32 bridge (ESPHome)</option>
            <option value="ha">Home Assistant</option>
            <option value="mock">Demo (mock)</option>
          </select>
        </label>
        <label className={label}>
          Driver id (name of this connection)
          <input className={input} value={t.id} onChange={(e) => setT({ ...t, id: e.target.value.trim() })} />
        </label>
        {t.kind === "esp" && (
          <label className={label}>
            Bridge URL
            <input className={input} value={t.baseUrl} onChange={(e) => setT({ ...t, baseUrl: e.target.value })} />
          </label>
        )}
        {t.kind === "ha" && (
          <>
            <label className={label}>
              WebSocket URL
              <input className={input} value={t.url} onChange={(e) => setT({ ...t, url: e.target.value })} />
            </label>
            <label className={label}>
              Long-lived token
              <input
                className={input}
                type="password"
                value={t.token}
                onChange={(e) => setT({ ...t, token: e.target.value })}
              />
            </label>
            <small className="text-slate-400">
              Create it in Home Assistant: your profile name (bottom left) → Security → Long-lived access tokens →
              Create. Stored only in this browser's localStorage.
            </small>
          </>
        )}
        {err && (
          <p role="alert" className="text-sm text-red-300">
            {err}
          </p>
        )}
        <div className="flex gap-2">
          <button type="submit" className={`${btn} flex-1 bg-sky-500 text-white`}>
            {prev ? "Save connection" : "Add connection"}
          </button>
          {prev && (
            <button
              type="button"
              className={`${btn} bg-slate-800`}
              onClick={() => {
                setPrev(undefined);
                setErr(undefined);
              }}
            >
              Cancel
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

function DeviceForm({ editing, onDone }: { editing?: Device; onDone: () => void }) {
  const transports = useStore((s) => s.transports);
  const saveDevice = useStore((s) => s.saveDevice);
  const first = transports[0];
  const [name, setName] = useState(editing?.name ?? "");
  const [brand, setBrand] = useState<BrandId>((editing?.brand as BrandId) ?? "generic");
  const [picked, setDriverId] = useState(editing?.driverId ?? "");
  // fall back to the first connection when nothing (valid) is picked yet
  const driverId = transports.some((x) => x.id === picked) ? picked : (first?.id ?? "");
  const [nativeId, setNativeId] = useState(editing?.nativeId ?? "");
  const [err, setErr] = useState<string>();
  const [found, setFound] = useState<{ entityId: string; name: string }[]>();
  const discoverHa = useStore((s) => s.discoverHa);
  const kind = transports.find((x) => x.id === driverId)?.kind;
  const [heat, setHeat] = useState(!!editing?.heat);
  const preset = PRESETS[brand];
  const caps = preset.caps;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!kind) return setErr("Add a connection first");
    const d: Device = {
      id: `${kind}:${nativeId.trim()}`,
      name: name.trim(),
      type: "climate",
      driver: kind,
      driverId,
      nativeId: nativeId.trim(),
      brand,
      ...(heat ? { heat: true } : {}),
    };
    const r = saveDevice(d, editing?.id);
    setErr(r);
    if (!r) onDone();
  };

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-2xl bg-slate-900/50 p-3">
      <h3 className="font-medium">{editing ? "Edit device" : "Add device"}</h3>
      <label className={label}>
        Name
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Living room AC" />
      </label>
      <label className={label}>
        Brand preset
        <select className={input} value={brand} onChange={(e) => setBrand(e.target.value as BrandId)}>
          {(Object.keys(PRESETS) as BrandId[]).map((b) => (
            <option key={b} value={b}>
              {PRESETS[b].label}
            </option>
          ))}
        </select>
      </label>
      <p className="-mt-1 text-xs text-slate-400">
        {caps.temp.min}–{caps.temp.max}° step {caps.temp.step} · swing{" "}
        {caps.swings.length ? caps.swings.join("/") : "none"} · eco {caps.eco ? "yes" : "no"} · IR {preset.protocol}
      </p>
      {preset.note && <p className="-mt-2 text-xs text-slate-500">{preset.note}</p>}
      {preset.esphome && <p className="-mt-2 text-xs text-slate-500">ESPHome: platform {preset.esphome}</p>}
      <label className="flex min-h-12 items-center gap-3 text-sm text-slate-300">
        <input type="checkbox" className="h-5 w-5" checked={heat} onChange={(e) => setHeat(e.target.checked)} />
        Reverse-cycle (has heat mode)
      </label>
      <label className={label}>
        Driver id (connection)
        <select className={input} value={driverId} onChange={(e) => setDriverId(e.target.value)}>
          {transports.map((x) => (
            <option key={x.id} value={x.id}>
              {x.id} ({x.kind})
            </option>
          ))}
        </select>
      </label>
      {kind === "ha" && (
        <div className="grid gap-2">
          <button
            type="button"
            className={`${btn} bg-slate-800`}
            onClick={() => {
              setErr(undefined);
              discoverHa(driverId).then(setFound, (e) => setErr(e instanceof Error ? e.message : String(e)));
            }}
          >
            Find climate entities
          </button>
          {found && !found.length && <p className="text-xs text-slate-400">No climate entities found.</p>}
          {found?.map((f) => (
            <button
              key={f.entityId}
              type="button"
              className={`${btn} bg-slate-900 text-left`}
              onClick={() => {
                setNativeId(f.entityId);
                if (!name.trim()) setName(f.name);
              }}
            >
              {f.name} <span className="text-xs text-slate-400">{f.entityId}</span>
            </button>
          ))}
        </div>
      )}
      <label className={label}>
        Device id on that connection
        <input
          className={input}
          value={nativeId}
          onChange={(e) => setNativeId(e.target.value)}
          placeholder={kind ? HINT[kind] : ""}
        />
      </label>
      {err && (
        <p role="alert" className="text-sm text-red-300">
          {err}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={`${btn} flex-1 bg-sky-500 text-white`}>
          {editing ? "Save device" : "Add device"}
        </button>
        {editing && (
          <button type="button" className={`${btn} bg-slate-800`} onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

export function Setup() {
  const [editing, setEditing] = useState<Device>();
  const [formKey, setFormKey] = useState(0);
  const done = () => {
    setEditing(undefined);
    setFormKey((k) => k + 1);
  };
  return (
    <div className="grid gap-6">
      <TransportForm />
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Devices</h2>
        <DeviceList
          manage
          onEdit={(d) => {
            setEditing(d);
            setFormKey((k) => k + 1);
          }}
        />
        <DeviceForm key={`${formKey}-${editing?.id ?? "new"}`} editing={editing} onDone={done} />
      </section>
    </div>
  );
}
