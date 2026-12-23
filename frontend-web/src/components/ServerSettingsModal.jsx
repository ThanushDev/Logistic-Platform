import { useState } from "react";
import { RotateCcw, Server } from "lucide-react";
import Modal from "./Modal";
import Button from "./ui/Button";
import {
  getBuildApiUrl,
  getRuntimeApiUrl,
  normalizeApiUrl,
  resetRuntimeApiUrl,
  setRuntimeApiUrl,
} from "../services/config";

// Desktop-only screen for overriding the backend URL at runtime (e.g. when
// the Render service URL changes after the installer was built).
export default function ServerSettingsModal({ onClose }) {
  const currentRuntime = getRuntimeApiUrl();
  const buildUrl = getBuildApiUrl();
  const [value, setValue] = useState(currentRuntime || buildUrl);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const apply = (nextValue, { reset = false } = {}) => {
    setError("");
    if (!reset) {
      const normalized = normalizeApiUrl(nextValue);
      if (!normalized) {
        setError("Enter a valid http(s) API URL, for example https://your-api.onrender.com/api");
        return;
      }
      if (!/\/api$/i.test(normalized)) {
        setError("The API URL should normally end with /api.");
        return;
      }
      setSaving(true);
      setRuntimeApiUrl(normalized);
    } else {
      setSaving(true);
      resetRuntimeApiUrl();
    }
    setTimeout(() => window.location.reload(), 150);
  };

  return (
    <Modal
      title="Server settings"
      subtitle="Choose which backend this desktop app connects to."
      onClose={onClose}
      footer={
        <>
          <Button
            variant="secondary"
            onClick={() => apply("", { reset: true })}
            disabled={saving}
            className="gap-1.5"
          >
            <RotateCcw size={14} /> Reset to default
          </Button>
          <Button onClick={() => apply(value)} disabled={saving} className="gap-1.5">
            <Server size={14} /> {saving ? "Saving..." : "Save & reload"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
          <p>
            <span className="font-semibold text-slate-600">Built-in default:</span>{" "}
            <span className="break-all font-mono">{buildUrl}</span>
          </p>
          <p className="mt-1">
            <span className="font-semibold text-slate-600">Active override:</span>{" "}
            <span className="break-all font-mono">{currentRuntime || "None (using default)"}</span>
          </p>
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">
            API base URL
          </label>
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="https://your-service.onrender.com/api"
            className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-slate-400 focus:ring-4 focus:ring-slate-950/5"
          />
          <p className="mt-1.5 text-xs text-slate-400">
            Use the full API base, including <span className="font-mono">/api</span>.
            The app reloads after saving.
          </p>
        </div>
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-600">
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}
