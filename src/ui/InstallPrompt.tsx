import { useEffect, useState } from "react";

interface BIPEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

/** Shows "Install app" when the browser says the PWA is installable (Chromium/Android). iOS: use Share > Add to Home Screen. */
export function InstallPrompt() {
  const [ev, setEv] = useState<BIPEvent>();
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEv(e as BIPEvent);
    };
    const onInstalled = () => setEv(undefined);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  if (!ev) return null;
  return (
    <button
      className="mb-3 min-h-12 w-full rounded-xl bg-sky-500/20 px-4 text-sm font-medium text-sky-300"
      onClick={async () => {
        await ev.prompt();
        await ev.userChoice;
        setEv(undefined);
      }}
    >
      Install app
    </button>
  );
}
