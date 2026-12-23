import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarPlus,
  KeyRound,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Unlink,
  X,
} from "lucide-react";
import api, { getApiErrorMessage } from "../services/api";
import Button from "../components/ui/Button";
import CopyField from "../components/CopyField";
import { PLAN_DAYS, formatDate, planLabel, statusMeta } from "../utils/status";

const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors duration-200 focus:border-slate-400 focus:ring-4 focus:ring-slate-950/5";

function Row({ label, value }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm text-slate-800">{value}</dd>
    </div>
  );
}

export default function AgencyDetailDrawer({ agencyId, onClose, onChanged }) {
  const [agency, setAgency] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [secret, setSecret] = useState(null);
  const [extendDays, setExtendDays] = useState("");
  const [extendDate, setExtendDate] = useState("");
  const [notes, setNotes] = useState("");

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get(`/admin/agencies/${agencyId}`);
      setAgency(data.agency);
      setNotes(data.agency?.notes || "");
      setExtendDays(String(PLAN_DAYS[data.agency?.plan] || 30));
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load agency"));
    } finally {
      setLoading(false);
    }
  }, [agencyId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const runAction = async (action, fn) => {
    setActionError("");
    setActionSuccess("");
    setBusyAction(action);
    try {
      await fn();
    } catch (err) {
      setActionError(getApiErrorMessage(err, "Action failed"));
    } finally {
      setBusyAction("");
    }
  };

  const handleStatus = (status) =>
    runAction("status", async () => {
      const { data } = await api.patch(`/admin/agencies/${agencyId}/status`, { status });
      setAgency((prev) => ({ ...prev, ...data.agency }));
      setActionSuccess(status === "suspended" ? "Agency suspended." : "Agency reactivated.");
      onChanged?.();
    });

  const handleExtend = (e) => {
    e.preventDefault();
    runAction("extend", async () => {
      const payload = extendDate
        ? { expires_at: extendDate }
        : { days: Number(extendDays) };
      if (!extendDate) {
        const days = Number(extendDays);
        if (!Number.isInteger(days) || days <= 0 || days > 3650) {
          throw new Error("Enter a positive number of days (max 3650) or pick a date.");
        }
      }
      const { data } = await api.post(
        `/admin/agencies/${agencyId}/extend-licence`,
        payload
      );
      setAgency((prev) => ({ ...prev, ...data.agency }));
      setExtendDate("");
      setActionSuccess(`Licence extended to ${formatDate(data.agency.licence_expires_at)}.`);
      onChanged?.();
    });
  };

  const handleRegenerateKey = () => {
    if (
      !window.confirm(
        "Regenerate the licence key? The agency will be reset to pending activation and all activated devices will be unlinked."
      )
    ) {
      return;
    }
    runAction("regenerate", async () => {
      const { data } = await api.post(`/admin/agencies/${agencyId}/regenerate-key`);
      setAgency((prev) => {
        const merged = { ...prev, ...data.agency };
        merged.activations = [];
        return merged;
      });
      setSecret({
        label: "New licence key",
        value: data.licence_key,
        warning:
          "Copy this key now. It is shown only once. The agency must activate again with it.",
      });
      setActionSuccess("Licence key regenerated.");
      onChanged?.();
    });
  };

  const handleResetOwnerPassword = () =>
    runAction("resetPassword", async () => {
      const { data } = await api.post(
        `/admin/agencies/${agencyId}/reset-owner-password`
      );
      setSecret({
        label: "Temporary owner password",
        value: data.temporary_password,
        warning:
          "Copy this password now. It is shown only once. The owner must change it on next sign-in.",
      });
      setAgency((prev) =>
        prev ? { ...prev, owner_id: data.owner?.id ?? prev.owner_id } : prev
      );
      setActionSuccess("Owner password reset. Share the temporary password securely.");
      onChanged?.();
    });

  const handleUnlinkDevices = () => {
    if (!window.confirm("Unlink all activated devices for this agency?")) return;
    runAction("unlink", async () => {
      const { data } = await api.post(`/admin/agencies/${agencyId}/unlink-devices`);
      setAgency((prev) => (prev ? { ...prev, activations: [] } : prev));
      setActionSuccess(`Unlinked ${data.unlinked ?? 0} device(s).`);
      onChanged?.();
    });
  };

  const handleSaveNotes = (e) => {
    e.preventDefault();
    runAction("notes", async () => {
      const { data } = await api.patch(`/admin/agencies/${agencyId}`, {
        notes: notes.trim() || null,
      });
      setAgency((prev) => ({ ...prev, ...data.agency }));
      setActionSuccess("Notes saved.");
      onChanged?.();
    });
  };

  const meta = statusMeta(agency?.status);
  const planDays = PLAN_DAYS[agency?.plan] || 30;
  const expired =
    agency?.licence_expires_at && new Date(agency.licence_expires_at).getTime() < Date.now();

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
              Agency details
            </p>
            <h2 className="mt-1 truncate text-lg font-bold text-slate-900">
              {loading && !agency ? "Loading..." : agency?.name || "Agency"}
            </h2>
            {agency && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.badge}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                  {meta.label}
                </span>
                <span className="text-xs text-slate-400">
                  {planLabel(agency.plan)} plan · ID #{agency.id}
                </span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="cursor-pointer rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {loading && !agency ? (
            <p className="py-10 text-center text-sm text-slate-400">Loading agency...</p>
          ) : error ? (
            <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              <p>{error}</p>
              <Button variant="secondary" size="sm" onClick={loadDetail} className="gap-1.5">
                <RefreshCw size={14} /> Retry
              </Button>
            </div>
          ) : agency ? (
            <>
              {actionError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-600">
                  {actionError}
                </div>
              )}
              {actionSuccess && !secret && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
                  {actionSuccess}
                </div>
              )}
              {secret && (
                <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2 text-sm text-amber-800">
                      <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-600" />
                      <p>{secret.warning}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSecret(null)}
                      aria-label="Dismiss secret"
                      className="cursor-pointer rounded p-1 text-amber-700 hover:bg-amber-100"
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <CopyField label={secret.label} value={secret.value} />
                </div>
              )}

              {/* Overview */}
              <section>
                <h3 className="mb-3 text-sm font-semibold text-slate-900">Overview</h3>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  <Row label="Contact email" value={agency.contact_email || "—"} />
                  <Row label="Phone" value={agency.phone || "—"} />
                  <Row label="Created" value={formatDate(agency.created_at)} />
                  <Row
                    label="Licence activated"
                    value={formatDate(agency.licence_activated_at, { withTime: true })}
                  />
                  <Row
                    label="Licence expires"
                    value={
                      <span className={expired ? "font-semibold text-red-600" : ""}>
                        {formatDate(agency.licence_expires_at, { withTime: true })}
                        {expired ? " (expired)" : ""}
                      </span>
                    }
                  />
                  <Row
                    label="Usage"
                    value={`${agency.driver_count ?? 0}/${agency.max_drivers} drivers · ${
                      agency.vehicle_count ?? 0
                    }/${agency.max_vehicles} vehicles`}
                  />
                </dl>
              </section>

              {/* Owner */}
              <section>
                <h3 className="mb-3 text-sm font-semibold text-slate-900">Agency owner</h3>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  <Row label="Name" value={agency.owner_name || "—"} />
                  <Row label="Email" value={agency.owner_email || "—"} />
                  <Row label="Phone" value={agency.owner_phone || "—"} />
                  <Row
                    label="Last login"
                    value={formatDate(agency.last_login_at, { withTime: true })}
                  />
                </dl>
              </section>

              {/* Licence actions */}
              <section>
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  Licence management
                </h3>
                <div className="space-y-4 rounded-xl border border-slate-200 p-4">
                  {/* Suspend / reactivate */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-800">Access control</p>
                      <p className="text-xs text-slate-500">
                        Suspend or reactivate this agency's access immediately.
                      </p>
                    </div>
                    {agency.status === "suspended" ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleStatus("active")}
                        disabled={busyAction === "status"}
                        className="gap-1.5"
                      >
                        <PlayCircle size={14} /> Reactivate
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleStatus("suspended")}
                        disabled={busyAction === "status" || agency.status !== "active"}
                        className="gap-1.5"
                        title={
                          agency.status !== "active"
                            ? "Only active agencies can be suspended"
                            : undefined
                        }
                      >
                        <PauseCircle size={14} /> Suspend
                      </Button>
                    )}
                  </div>

                  <div className="border-t border-slate-100" />

                  {/* Extend licence */}
                  <form onSubmit={handleExtend} className="space-y-2.5">
                    <div>
                      <p className="text-sm font-medium text-slate-800">Extend licence</p>
                      <p className="text-xs text-slate-500">
                        Extends from the current expiry date (or today if already expired).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="w-32">
                        <label className="mb-1 block text-xs text-slate-500">Days</label>
                        <input
                          type="number"
                          min="1"
                          max="3650"
                          value={extendDays}
                          onChange={(e) => setExtendDays(e.target.value)}
                          disabled={Boolean(extendDate)}
                          className={inputCls}
                        />
                      </div>
                      <div className="min-w-[150px] flex-1">
                        <label className="mb-1 block text-xs text-slate-500">
                          Or new expiry date
                        </label>
                        <input
                          type="date"
                          value={extendDate}
                          onChange={(e) => setExtendDate(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <Button
                        type="submit"
                        size="sm"
                        variant="secondary"
                        disabled={busyAction === "extend"}
                        className="gap-1.5"
                      >
                        <CalendarPlus size={14} />
                        {busyAction === "extend" ? "Extending..." : "Extend"}
                      </Button>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Plan default: {planDays} days ({planLabel(agency.plan)}).
                    </p>
                  </form>

                  <div className="border-t border-slate-100" />

                  {/* Key + password + devices */}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleRegenerateKey}
                      disabled={busyAction === "regenerate"}
                      className="gap-1.5"
                    >
                      <KeyRound size={14} /> Regenerate key
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleResetOwnerPassword}
                      disabled={busyAction === "resetPassword"}
                      className="gap-1.5"
                    >
                      <RotateCcw size={14} /> Reset owner password
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleUnlinkDevices}
                      disabled={busyAction === "unlink"}
                      className="gap-1.5"
                    >
                      <Unlink size={14} /> Unlink devices
                    </Button>
                  </div>
                </div>
              </section>

              {/* Activations */}
              <section>
                <h3 className="mb-3 flex items-center justify-between text-sm font-semibold text-slate-900">
                  <span>Activated devices</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-500">
                    {agency.activations?.length || 0}
                  </span>
                </h3>
                {agency.activations?.length ? (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {agency.activations.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                      >
                        <span className="min-w-0 truncate text-slate-700">
                          {a.device_label || "Unknown device"}
                        </span>
                        <span className="shrink-0 text-xs text-slate-400">
                          {formatDate(a.activated_at, { withTime: true })}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-slate-200 px-4 py-4 text-center text-xs text-slate-400">
                    No devices activated yet.
                  </p>
                )}
              </section>

              {/* Notes */}
              <section>
                <form onSubmit={handleSaveNotes}>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">
                    Internal notes
                  </label>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                    placeholder="Add internal notes about this agency..."
                    className={inputCls}
                  />
                  <div className="mt-2 flex justify-end">
                    <Button
                      type="submit"
                      size="sm"
                      variant="secondary"
                      disabled={busyAction === "notes"}
                      className="gap-1.5"
                    >
                      <Save size={14} /> {busyAction === "notes" ? "Saving..." : "Save notes"}
                    </Button>
                  </div>
                </form>
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
