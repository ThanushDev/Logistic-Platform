import { useState } from "react";
import { KeyRound, LogOut, RefreshCw, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { getApiErrorMessage, getApiErrorCode } from "../services/api";
import { planLabel, formatDate } from "../utils/status";

// Shown while the agency licence is pending_activation. Only the agency owner
// can submit the one-time activation key; other roles see a waiting message.
export default function LicenceActivation() {
  const { user, agency, activateLicence, refreshSession, logout } = useAuth();
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const isOwner = user?.role === "agency_owner";

  const handleCheckAgain = async () => {
    setChecking(true);
    try {
      await refreshSession();
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const trimmed = key.trim().toUpperCase();
    if (!trimmed) {
      setError("Enter the licence key from your administrator");
      return;
    }
    setBusy(true);
    try {
      await activateLicence(trimmed);
    } catch (err) {
      if (getApiErrorCode(err) === "LICENCE_ALREADY_ACTIVATED") {
        await refreshSession();
        return;
      }
      setError(getApiErrorMessage(err, "Unable to activate licence"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-white">LogiX Agency</h1>
          <p className="mt-1 text-sm text-slate-400">Licence activation</p>
        </div>

        <div className="rounded-2xl border border-slate-700 bg-slate-800 p-8">
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-300">
              <KeyRound size={22} />
            </div>
            <h2 className="mt-3 text-lg font-semibold text-white">
              Activate your agency licence
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              {agency?.name ? `${agency.name} is` : "Your agency is"} almost ready. Enter the
              licence key provided by your LogiX administrator to start your plan.
            </p>
          </div>

          {agency && (
            <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-slate-700 bg-slate-900/50 p-4 text-xs">
              <div>
                <p className="text-slate-500">Plan</p>
                <p className="mt-0.5 font-semibold text-slate-200">
                  {planLabel(agency.plan)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Licence status</p>
                <p className="mt-0.5 font-semibold text-amber-300">Pending activation</p>
              </div>
              <div>
                <p className="text-slate-500">Driver limit</p>
                <p className="mt-0.5 font-semibold text-slate-200">{agency.max_drivers}</p>
              </div>
              <div>
                <p className="text-slate-500">Vehicle limit</p>
                <p className="mt-0.5 font-semibold text-slate-200">{agency.max_vehicles}</p>
              </div>
              {agency.licence_expires_at && (
                <div className="col-span-2">
                  <p className="text-slate-500">Planned expiry</p>
                  <p className="mt-0.5 font-semibold text-slate-200">
                    {formatDate(agency.licence_expires_at)}
                  </p>
                </div>
              )}
            </div>
          )}

          {isOwner ? (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-700 bg-red-900/40 px-4 py-2.5 text-sm text-red-300"
                >
                  {error}
                </div>
              )}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-300">
                  Licence key
                </label>
                <input
                  value={key}
                  onChange={(e) => setKey(e.target.value.toUpperCase())}
                  placeholder="XXXX-XXXX-XXXX-XXXX"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full rounded-lg border border-slate-600 bg-slate-700 px-4 py-2.5 font-mono text-sm tracking-widest text-white placeholder-slate-500 outline-none focus:border-transparent focus:ring-2 focus:ring-blue-500"
                />
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Activation is one-time and links this device to your agency licence.
                </p>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
              >
                <ShieldCheck size={16} />
                {busy ? "Activating..." : "Activate licence"}
              </button>
            </form>
          ) : (
            <div className="mt-5 space-y-3">
              <div className="rounded-lg border border-slate-700 bg-slate-900/50 px-4 py-3 text-center text-sm text-slate-300">
                Ask your agency owner to activate the licence. You will get access as soon as
                it is active.
              </div>
              <button
                type="button"
                onClick={handleCheckAgain}
                disabled={checking}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-600 bg-slate-700 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-600 disabled:opacity-50"
              >
                <RefreshCw size={15} className={checking ? "animate-spin" : ""} />
                {checking ? "Checking..." : "Check again"}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={logout}
            className="mx-auto mt-5 flex cursor-pointer items-center gap-1.5 text-xs text-slate-400 transition hover:text-slate-200"
          >
            <LogOut size={13} /> Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
