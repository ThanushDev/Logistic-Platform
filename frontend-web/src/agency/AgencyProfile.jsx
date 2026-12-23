import { useState } from "react";
import { Building2, Server, ShieldCheck, User } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { isDesktop } from "../services/config";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import ChangePasswordForm from "../components/ChangePasswordForm";
import ServerSettingsModal from "../components/ServerSettingsModal";
import { formatDate, planLabel, statusMeta } from "../utils/status";

const ROLE_LABELS = {
  agency_owner: "Agency owner",
  dispatcher: "Dispatcher",
  driver: "Driver",
};

function initialsOf(name) {
  return (name || "?")
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function InfoRow({ label, value }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm text-slate-800">{value}</dd>
    </div>
  );
}

export default function AgencyProfile() {
  const { user, agency } = useAuth();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const meta = statusMeta(agency?.status);
  const expired =
    agency?.licence_expires_at && new Date(agency.licence_expires_at).getTime() < Date.now();

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 lg:p-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
          Account
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          Profile &amp; Licence
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Your account details, agency licence status and password.
        </p>
      </header>

      <Card className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-slate-600 to-slate-900 text-lg font-semibold text-white">
          {initialsOf(user?.name)}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold text-slate-900">{user?.name}</h2>
          <p className="truncate text-sm text-slate-500">{user?.email}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              <User size={13} /> {ROLE_LABELS[user?.role] || user?.role}
            </span>
            <span className="text-xs text-slate-400">
              Last login: {formatDate(user?.last_login_at, { withTime: true })}
            </span>
          </div>
        </div>
        {isDesktop() && (
          <Button
            variant="secondary"
            onClick={() => setSettingsOpen(true)}
            className="gap-2 self-start sm:self-auto"
          >
            <Server size={15} /> Server settings
          </Button>
        )}
      </Card>

      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Building2 size={18} className="text-slate-400" />
              {agency?.name || "Agency licence"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {planLabel(agency?.plan)} plan. Licence renewals and plan changes are handled by
              your LogiX administrator.
            </p>
          </div>
          <span
            className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${meta.badge}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
            {meta.label}
          </span>
        </div>

        <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-3">
          <InfoRow
            label="Licence expiry"
            value={
              <span className={expired ? "font-semibold text-red-600" : "font-semibold"}>
                {formatDate(agency?.licence_expires_at, { withTime: true })}
                {expired ? " (expired)" : ""}
              </span>
            }
          />
          <InfoRow
            label="Licence activated"
            value={formatDate(agency?.licence_activated_at, { withTime: true })}
          />
          <InfoRow label="Plan" value={planLabel(agency?.plan)} />
          <InfoRow
            label="Driver slots"
            value={agency?.max_drivers != null ? `${agency.max_drivers} drivers` : "—"}
          />
          <InfoRow
            label="Vehicle slots"
            value={agency?.max_vehicles != null ? `${agency.max_vehicles} vehicles` : "—"}
          />
          <InfoRow label="Contact email" value={agency?.contact_email || "—"} />
        </dl>

        <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
          <ShieldCheck size={15} className="mt-0.5 shrink-0 text-slate-400" />
          <p>
            Your licence is enforced on every request, background job and live connection. If
            it expires or is suspended, agency access stops immediately until your administrator
            extends or reactivates it.
          </p>
        </div>
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-slate-900">Change password</h2>
        <p className="mb-5 mt-1 text-sm text-slate-500">
          Use at least 8 characters. You will stay signed in after changing it.
        </p>
        <ChangePasswordForm />
      </Card>

      {settingsOpen && (
        <ServerSettingsModal onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  );
}
