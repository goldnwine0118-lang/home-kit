import type { Device } from "../core/types";
import { store, useStore } from "../store";

export function DeviceList({ devices, selected, onSelect }: { devices: Device[]; selected?: string; onSelect: (id: string) => void }) {
  useStore();
  if (!devices.length) return <p>No devices found.</p>;
  return (
    <ul style={{ listStyle: "none", padding: 0, display: "flex", gap: 8, flexWrap: "wrap" }}>
      {devices.map((d) => {
        const s = store.registry.shadow.get(d.id);
        return (
          <li key={d.id}>
            <button onClick={() => onSelect(d.id)} aria-pressed={d.id === selected}>
              {d.name} {s ? (s.state.on ? "●" : "○") : "?"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
