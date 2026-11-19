import { useStore } from "../store";

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  if (!toasts.length) return null;
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 mx-auto grid max-w-md gap-2 p-4"
      role="status"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismiss(t.id)}
          className="pointer-events-auto min-h-12 rounded-xl bg-slate-800 px-4 py-3 text-left text-sm text-slate-100 shadow-lg ring-1 ring-slate-600"
        >
          {t.text}
        </button>
      ))}
    </div>
  );
}
