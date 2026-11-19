import { useStore } from "../store";

export function DeviceList() {
  const devices = useStore((s) => s.devices);
  const activeId = useStore((s) => s.activeId);
  const states = useStore((s) => s.states);
  const setActive = useStore((s) => s.setActive);
  if (devices.length < 2) return null; // single AC: nothing to pick
  return (
    <ul className="mb-3 flex flex-wrap gap-2">
      {devices.map((d) => (
        <li key={d.id}>
          <button
            onClick={() => setActive(d.id)}
            aria-pressed={d.id === activeId}
            className={`min-h-12 rounded-xl px-4 text-sm ${d.id === activeId ? "bg-sky-500 text-white" : "bg-slate-800 text-slate-300"}`}
          >
            {d.name} {states[d.id]?.on ? "●" : "○"}
          </button>
        </li>
      ))}
    </ul>
  );
}
