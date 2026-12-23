import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Truck,
  UserPlus,
  Users,
} from "lucide-react";
import api, { getApiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import { formatDate, planLabel, statusMeta } from "../utils/status";

const ROLE_LABELS = {
  agency_owner: "Agency owner",
  dispatcher: "Dispatcher",
  driver: "Driver",
};

const ALERT_LABELS = {
  revenue_license: "Revenue Licence",
  emission_test: "Emission Test",
  driving_license: "Driving Licence",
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

function usageTone(count, max) {
  if (max > 0 && count >= max) return "bg-red-500";
  if (max > 0 && count / max >= 0.8) return "bg-amber-500";
  return "bg-slate-900";
}

function ExpiryRow({ item }) {
  const days = Number(item.days_until_expiry);
  const tone =
    days <= 0
      ? "bg-red-100 text-red-700"
      : days <= 7
        ? "bg-amber-100 text-amber-700"
        : "bg-slate-100 text-slate-600";
  const label = days <= 0 ? "Overdue" : `${days} day${days === 1 ? "" : "s"} left`;
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-slate-800">
          {item.reference || item.owner_name || `#${item.entity_id}`}
        </p>
        <p className="truncate text-xs text-slate-400">
          {ALERT_LABELS[item.alert_type] || item.alert_type} ·{" "}
          {formatDate(item.expiry_date)}
        </p>
      </div>
      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>
        {label}
      </span>
    </div>
  );
}

export default function AgencyDashboard() {
  const { user, agency } = useAuth();
  const [lorries, setLorries] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [trips, setTrips] = useState([]);
  const [expiring, setExpiring] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const results = await Promise.allSettled([
        api.get("/lorries"),
        api.get("/users/drivers"),
        api.get("/trips"),
        api.get("/expiry-alerts/expiring?days=30"),
      ]);
      const [lRes, dRes, tRes, eRes] = results;
      if (lRes.status === "fulfilled") {
        setLorries(Array.isArray(lRes.value.data?.lorries) ? lRes.value.data.lorries : []);
      }
      if (dRes.status === "fulfilled") {
        setDrivers(Array.isArray(dRes.value.data?.drivers) ? dRes.value.data.drivers : []);
      }
      if (tRes.status === "fulfilled") {
        setTrips(Array.isArray(tRes.value.data?.trips) ? tRes.value.data.trips : []);
      }
      if (eRes.status === "fulfilled") {
        setExpiring(Array.isArray(eRes.value.data?.expiring) ? eRes.value.data.expiring : []);
      }
      const failed = results.find((r) => r.status === "rejected");
      if (failed) {
        setError(getApiErrorMessage(failed.reason, "Failed to load dashboard data"));
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load dashboard data"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const activeTrips = trips.filter((t) =>
    ["planned", "scheduled", "active", "in_progress"].includes(t.status)
  ).length;

  const meta = statusMeta(agency?.status || "active");
  const maxDrivers = Number(agency?.max_drivers) || 0;
  const maxVehicles = Number(agency?.max_vehicles) || 0;
  const driverPct = maxDrivers > 0 ? Math.min(100, Math.round((drivers.length / maxDrivers) * 100)) : 0;
  const vehiclePct = maxVehicles > 0 ? Math.min(100, Math.round((lorries.length / maxVehicles) * 100)) : 0;

  const statCards = [
    {
      label: "Fleet Vehicles",
      value: lorries.length,
      icon: Truck,
      wrap: "bg-blue-50 text-blue-600",
    },
    {
      label: "Registered Drivers",
      value: drivers.length,
      icon: Users,
      wrap: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Active Trips",
      value: activeTrips,
      icon: Clock,
      wrap: "bg-violet-50 text-violet-600",
    },
    {
      label: "Expiring in 30 days",
      value: expiring.length,
      icon: AlertTriangle,
      wrap: "bg-amber-50 text-amber-600",
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-8 p-6 lg:p-8">
      {/* ── Header ── */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            Agency Workspace
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {agency?.name || "Fleet Overview"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Monitor your fleet, drivers, trips and licence at a glance.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start rounded-2xl border border-slate-200/60 bg-white py-2 pl-2 pr-5 shadow-sm sm:self-auto">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-slate-600 to-slate-900 text-xs font-semibold text-white">
            {initialsOf(user?.name)}
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-slate-800">{user?.name}</p>
            <p className="text-xs font-medium text-slate-400">
              {ROLE_LABELS[user?.role] || user?.role}
            </p>
          </div>
        </div>
      </header>

      {error && (
        <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={fetchData} className="gap-1.5 self-start sm:self-auto">
            <RefreshCw size={14} /> Retry
          </Button>
        </div>
      )}

      {/* ── KPI Metrics ── */}
      <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => (
          <Card key={card.label} className="flex items-center gap-4">
            <div className={`rounded-xl p-3 ${card.wrap}`}>
              <card.icon size={22} />
            </div>
            <div>
              <p className="text-2xl font-bold tracking-tight text-slate-900">
                {loading ? (
                  <span className="inline-block h-8 w-14 animate-pulse rounded bg-slate-200" />
                ) : (
                  card.value
                )}
              </p>
              <p className="text-sm font-medium text-slate-500">{card.label}</p>
            </div>
          </Card>
        ))}
      </section>

      {/* ── Licence + Quick Actions ── */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <ShieldCheck size={18} className="text-slate-400" />
                Agency Licence
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {planLabel(agency?.plan)} plan · {maxDrivers} driver slots ·{" "}
                {maxVehicles} vehicle slots
              </p>
            </div>
            <span
              className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${meta.badge}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
              {meta.label}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Licence expiry
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-800">
                {formatDate(agency?.licence_expires_at, { withTime: true })}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                Activated: {formatDate(agency?.licence_activated_at)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Contact
              </p>
              <p className="mt-1 truncate text-sm font-semibold text-slate-800">
                {agency?.contact_email || user?.email || "—"}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                Plan renewals are handled by your LogiX administrator.
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600">Drivers</span>
                <span className="text-slate-400">
                  {drivers.length} / {maxDrivers}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${usageTone(drivers.length, maxDrivers)}`}
                  style={{ width: `${driverPct}%` }}
                />
              </div>
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600">Vehicles</span>
                <span className="text-slate-400">
                  {lorries.length} / {maxVehicles}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${usageTone(lorries.length, maxVehicles)}`}
                  style={{ width: `${vehiclePct}%` }}
                />
              </div>
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="text-base font-semibold text-slate-900">Quick Actions</h2>
          <p className="mt-1 text-sm text-slate-500">Jump straight to common tasks.</p>
          <div className="mt-4 space-y-2">
            <Button
              className="w-full justify-start gap-2"
              onClick={() => (window.location.hash = "#lorries")}
            >
              <Plus size={16} /> Register a lorry
            </Button>
            <Button
              variant="secondary"
              className="w-full justify-start gap-2"
              onClick={() => (window.location.hash = "#drivers")}
            >
              <Users size={16} /> Manage drivers
            </Button>
            {user?.role === "agency_owner" && (
              <Button
                variant="secondary"
                className="w-full justify-start gap-2"
                onClick={() => (window.location.hash = "#staff")}
              >
                <UserPlus size={16} /> Create staff accounts
              </Button>
            )}
            <Button
              variant="secondary"
              className="w-full justify-start gap-2"
              onClick={() => (window.location.hash = "#trip-assignments")}
            >
              <Clock size={16} /> Assign trips
            </Button>
          </div>
        </Card>
      </section>

      {/* ── Expiring documents ── */}
      <Card padded={false}>
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <AlertTriangle size={18} className="text-slate-400" />
              Expiring Soon
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Licences, emission tests and driving licences due within 30 days.
            </p>
          </div>
          <a
            href="#expiry-alerts"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-slate-600 transition-colors hover:text-slate-900"
          >
            View all <ArrowRight size={14} />
          </a>
        </div>

        {loading ? (
          <p className="px-6 py-10 text-center text-sm text-slate-400">
            Loading expiring documents...
          </p>
        ) : expiring.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-slate-400">
            Nothing is expiring in the next 30 days.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {expiring.slice(0, 5).map((item) => (
              <ExpiryRow
                key={`${item.entity_type}-${item.entity_id}-${item.alert_type}`}
                item={item}
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
