import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  PauseCircle,
  Plus,
  RefreshCw,
  Search,
  Building2,
  X,
} from "lucide-react";
import api, { getApiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import CreateAgencyModal from "./CreateAgencyModal";
import AgencyDetailDrawer from "./AgencyDetailDrawer";
import {
  AGENCY_STATUSES,
  STATUS_META,
  formatDate,
  planLabel,
  statusMeta,
} from "../utils/status";

const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors duration-200 focus:border-slate-400 focus:ring-4 focus:ring-slate-950/5";

const SUMMARY_CARDS = [
  {
    key: "pending_activation",
    label: "Pending activation",
    icon: Clock,
    iconWrap: "bg-amber-50 text-amber-600",
    ring: "ring-amber-300",
  },
  {
    key: "active",
    label: "Active licences",
    icon: CheckCircle2,
    iconWrap: "bg-emerald-50 text-emerald-600",
    ring: "ring-emerald-300",
  },
  {
    key: "suspended",
    label: "Suspended",
    icon: PauseCircle,
    iconWrap: "bg-red-50 text-red-600",
    ring: "ring-red-300",
  },
  {
    key: "expired",
    label: "Expired",
    icon: AlertTriangle,
    iconWrap: "bg-slate-100 text-slate-600",
    ring: "ring-slate-300",
  },
];

function initialsOf(name) {
  return (name || "?")
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState({
    pending_activation: 0,
    active: 0,
    suspended: 0,
    expired: 0,
    total: 0,
  });
  const [agencies, setAgencies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedAgencyId, setSelectedAgencyId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearchDebounced(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const { data } = await api.get("/admin/summary");
      setSummary({
        pending_activation: data.pending_activation || 0,
        active: data.active || 0,
        suspended: data.suspended || 0,
        expired: data.expired || 0,
        total: data.total || 0,
      });
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load summary"));
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  const fetchAgencies = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (statusFilter !== "all") params.status = statusFilter;
      if (searchDebounced) params.search = searchDebounced;
      const { data } = await api.get("/admin/agencies", { params });
      setAgencies(Array.isArray(data?.agencies) ? data.agencies : []);
      setError("");
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load agencies"));
      setAgencies([]);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchDebounced]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    fetchAgencies();
  }, [fetchAgencies]);

  const refreshAll = useCallback(() => {
    setError("");
    fetchSummary();
    fetchAgencies();
  }, [fetchSummary, fetchAgencies]);

  const filters = useMemo(
    () => [
      { key: "all", label: "All", count: summary.total },
      ...AGENCY_STATUSES.map((key) => ({
        key,
        label: STATUS_META[key].shortLabel,
        count: summary[key] || 0,
      })),
    ],
    [summary]
  );

  return (
    <div className="mx-auto max-w-7xl space-y-8 p-6 lg:p-8">
      {/* ── Header ── */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            Licence Console
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Agencies &amp; Licences
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Create agency workspaces, issue licence keys and manage access.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <Button
            onClick={() => setCreateOpen(true)}
            className="gap-2"
          >
            <Plus size={16} /> Create Agency
          </Button>
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200/60 bg-white py-2 pl-2 pr-4 shadow-sm">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-slate-600 to-slate-900 text-xs font-semibold text-white">
              {initialsOf(user?.name)}
            </div>
            <div className="leading-tight">
              <p className="text-sm font-semibold text-slate-800">{user?.name}</p>
              <p className="text-xs font-medium text-slate-400">Administrator</p>
            </div>
          </div>
        </div>
      </header>

      {error && (
        <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={refreshAll}
            className="gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw size={14} /> Retry
          </Button>
        </div>
      )}

      {/* ── Summary cards ── */}
      <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {SUMMARY_CARDS.map((card) => {
          const active = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setStatusFilter(active ? "all" : card.key)}
              className={`cursor-pointer text-left transition-transform duration-150 active:scale-[0.99]`}
            >
              <Card
                className={`flex items-center gap-4 transition-all ${
                  active ? `ring-2 ${card.ring} border-transparent` : "hover:border-slate-300"
                }`}
              >
                <div className={`rounded-xl p-3 ${card.iconWrap}`}>
                  <card.icon size={22} />
                </div>
                <div>
                  <p className="text-2xl font-bold tracking-tight text-slate-900">
                    {summaryLoading ? (
                      <span className="inline-block h-8 w-14 animate-pulse rounded bg-slate-200" />
                    ) : (
                      summary[card.key] || 0
                    )}
                  </p>
                  <p className="text-sm font-medium text-slate-500">{card.label}</p>
                </div>
              </Card>
            </button>
          );
        })}
      </section>

      {/* ── Filterable agencies table ── */}
      <Card padded={false}>
        <div className="flex flex-col gap-4 border-b border-slate-100 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <Building2 size={18} className="text-slate-400" />
            <h2 className="text-base font-semibold text-slate-900">Agencies</h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
              {agencies.length}
            </span>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-wrap gap-1.5">
              {filters.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setStatusFilter(f.key)}
                  className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                    statusFilter === f.key
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {f.label}
                  <span
                    className={`ml-1.5 ${
                      statusFilter === f.key ? "text-slate-300" : "text-slate-400"
                    }`}
                  >
                    {f.count}
                  </span>
                </button>
              ))}
            </div>

            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or email..."
                className={`${inputCls} w-full pl-9 pr-8 sm:w-64`}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-600"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-6 py-3">Agency</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Usage</th>
                <th className="px-4 py-3">Licence expiry</th>
                <th className="px-4 py-3">Last login</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-sm text-slate-400">
                    Loading agencies...
                  </td>
                </tr>
              ) : agencies.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center">
                    <p className="text-sm font-medium text-slate-600">No agencies found</p>
                    <p className="mt-1 text-xs text-slate-400">
                      {statusFilter !== "all" || searchDebounced
                        ? "Try clearing the filters or search."
                        : "Create your first agency to issue a licence key."}
                    </p>
                  </td>
                </tr>
              ) : (
                agencies.map((a) => {
                  const meta = statusMeta(a.status);
                  return (
                    <tr
                      key={a.id}
                      onClick={() => setSelectedAgencyId(a.id)}
                      className="cursor-pointer transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-600">
                            {initialsOf(a.name)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-800">{a.name}</p>
                            <p className="truncate text-xs text-slate-400">
                              {a.contact_email || "—"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="truncate text-slate-700">{a.owner_name || "—"}</p>
                        <p className="truncate text-xs text-slate-400">
                          {a.owner_email || "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          {planLabel(a.plan)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {a.driver_count ?? 0}/{a.max_drivers} drivers
                        <span className="block text-xs text-slate-400">
                          {a.vehicle_count ?? 0}/{a.max_vehicles} vehicles
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {a.licence_expires_at ? (
                          formatDate(a.licence_expires_at)
                        ) : (
                          <span className="text-slate-400">Not activated</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {a.last_login_at ? (
                          formatDate(a.last_login_at, { withTime: true })
                        ) : (
                          <span className="text-slate-400">Never</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.badge}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedAgencyId(a.id);
                          }}
                          className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {createOpen && (
        <CreateAgencyModal
          onClose={() => setCreateOpen(false)}
          onCreated={refreshAll}
        />
      )}

      {selectedAgencyId != null && (
        <AgencyDetailDrawer
          agencyId={selectedAgencyId}
          onClose={() => setSelectedAgencyId(null)}
          onChanged={refreshAll}
        />
      )}
    </div>
  );
}
