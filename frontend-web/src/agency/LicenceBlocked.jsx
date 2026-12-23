import { useState } from "react";
import { AlertTriangle, LogOut, RefreshCw, ShieldOff } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { formatDate } from "../utils/status";

const COPY = {
  LICENCE_SUSPENDED: {
    title: "Licence suspended",
    message:
      "Your agency licence has been suspended. Contact your LogiX administrator to reactivate access.",
    icon: ShieldOff,
    tone: "bg-red-500/15 text-red-300",
  },
  LICENCE_EXPIRED: {
    title: "Licence expired",
    message:
      "Your agency licence has expired. Ask your LogiX administrator to extend it, then check again.",
    icon: AlertTriangle,
    tone: "bg-amber-500/15 text-amber-300",
  },
  LICENCE_NOT_ACTIVATED: {
    title: "Licence not activated",
    message:
      "No active licence is linked to this account. Your agency owner needs to activate the licence with the key from your administrator.",
    icon: AlertTriangle,
    tone: "bg-amber-500/15 text-amber-300",
  },
};

export default function LicenceBlocked({ code, message }) {
  const { agency, user, refreshSession, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const info = COPY[code] || COPY.LICENCE_NOT_ACTIVATED;
  const Icon = info.icon;

  const handleRetry = async () => {
    setBusy(true);
    try {
      await refreshSession();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-white">LogiX Agency</h1>
          <p className="mt-1 text-sm text-slate-400">Licence access</p>
        </div>

        <div className="rounded-2xl border border-slate-700 bg-slate-800 p-8 text-center">
          <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${info.tone}`}>
            <Icon size={26} />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-white">{info.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            {message || info.message}
          </p>

          <div className="mt-5 space-y-1.5 rounded-xl border border-slate-700 bg-slate-900/50 px-4 py-3 text-xs text-slate-400">
            {agency?.name && (
              <p>
                Agency: <span className="font-semibold text-slate-200">{agency.name}</span>
              </p>
            )}
            {agency?.licence_expires_at && (
              <p>
                Licence expiry:{" "}
                <span className="font-semibold text-slate-200">
                  {formatDate(agency.licence_expires_at, { withTime: true })}
                </span>
              </p>
            )}
            <p>
              Error code: <span className="font-mono text-slate-300">{code || "LICENCE_ERROR"}</span>
            </p>
          </div>

          {user?.role === "agency_owner" && code !== "LICENCE_NOT_ACTIVATED" && (
            <p className="mt-4 text-xs text-slate-500">
              Signed in as agency owner. Contact your administrator to renew or reactivate the
              licence.
            </p>
          )}

          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={handleRetry}
              disabled={busy}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
            >
              <RefreshCw size={15} className={busy ? "animate-spin" : ""} />
              {busy ? "Checking..." : "Check again"}
            </button>
            <button
              type="button"
              onClick={logout}
              className="mx-auto flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs text-slate-400 transition hover:text-slate-200"
            >
              <LogOut size={13} /> Sign out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
