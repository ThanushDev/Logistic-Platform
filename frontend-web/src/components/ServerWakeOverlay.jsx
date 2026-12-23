import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  getServerWakeState,
  onServerWakeChange,
} from "../services/api";

// Shown when a request is waiting on a sleeping free-tier backend. A short
// delay prevents a flash for normal fast requests.
export default function ServerWakeOverlay() {
  const [state, setState] = useState(getServerWakeState);
  const [visible, setVisible] = useState(false);

  useEffect(() => onServerWakeChange(setState), []);

  useEffect(() => {
    if (!state.waking) {
      setVisible(false);
      return undefined;
    }
    const timer = setTimeout(() => setVisible(true), 900);
    return () => clearTimeout(timer);
  }, [state.waking]);

  if (!visible || !state.waking) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/70 px-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-blue-600">
          <Loader2 size={26} className="animate-spin" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900">
          Waking up the server...
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          Our hosting sleeps when idle. The first request can take up to a
          minute while the server starts back up.
        </p>
        {state.attempt > 0 && (
          <p className="mt-3 text-xs font-medium text-slate-400">
            Retrying connection (attempt {state.attempt})...
          </p>
        )}
      </div>
    </div>
  );
}
