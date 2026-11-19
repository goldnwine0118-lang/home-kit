import { PRESETS, type BrandId } from "../core/presets";
import type { Device } from "../core/types";
import { useStore } from "../store";

const chip = (on: boolean) =>
  `min-h-12 rounded-xl px-4 text-sm ${on ? "bg-sky-500 text-white" : "bg-slate-800 text-slate-300"}`;

/**
 * Default: chip picker for the Remote screen (hidden with a single device).
 * `manage`: full list with select / edit / delete for the Setup screen.
 */
export function DeviceList({ manage = false, onEdit }: { manage?: boolean; onEdit?: (d: Device) => void }) {
  const devices = useStore((s) => s.devices);
  const activeId = useStore((s) => s.activeId);
  const states = useStore((s) => s.states);
  const setActive = useStore((s) => s.setActive);
  const removeDevice = useStore((s) => s.removeDevice);

  if (!manage) {
    if (devices.length < 2) return null;
    return (
      <ul className="mb-3 flex flex-wrap gap-2">
        {devices.map((d) => (
          <li key={d.id}>
            <button
              onClick={() => setActive(d.id)}
              aria-pressed={d.id === activeId}
              className={chip(d.id === activeId)}
            >
              {d.name} {states[d.id]?.on ? "●" : "○"}
            </button>
          </li>
        ))}
      </ul>
    );
  }

  if (!devices.length) return <p className="text-sm text-slate-400">No devices yet.</p>;
  return (
    <ul className="grid gap-2">
      {devices.map((d) => (
        <li key={d.id} className="flex items-center gap-2 rounded-xl bg-slate-900 p-2 pl-4">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{d.name}</p>
            <p className="truncate text-xs text-slate-400">
              {PRESETS[d.brand as BrandId]?.label ?? "Generic"} · {d.driverId ?? d.driver} · {d.nativeId}
            </p>
          </div>
          <button className="min-h-12 min-w-12 rounded-xl bg-slate-800 px-3 text-sm" onClick={() => onEdit?.(d)}>
            Edit
          </button>
          <button
            className="min-h-12 min-w-12 rounded-xl bg-red-500/20 px-3 text-sm text-red-300"
            aria-label={`Delete ${d.name}`}
            onClick={() => window.confirm(`Delete ${d.name}?`) && removeDevice(d.id)}
          >
            ✕
          </button>
        </li>
      ))}
    </ul>
  );
}
