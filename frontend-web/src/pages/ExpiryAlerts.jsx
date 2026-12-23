import { useState, useEffect, useRef } from "react";
import { Calendar, Truck, Users, AlertTriangle, Bell, RefreshCw, X } from "lucide-react";
import api, { getApiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { getSocket } from "../services/websocket";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";

const ALERT_TYPES = {
  revenue_license: { label: "Revenue License", icon: Truck, color: "bg-blue-50 text-blue-600 border-blue-200" },
  emission_test: { label: "Emission Test", icon: Users, color: "bg-green-50 text-green-600 border-green-200" },
  driving_license: { label: "Driving License", icon: Calendar, color: "bg-purple-50 text-purple-600 border-purple-200" },
};

const URGENCY_COLORS = {
  overdue: "bg-red-100 text-red-700 border-red-200",
  critical: "bg-red-50 text-red-600 border-red-100",
  urgent: "bg-amber-50 text-amber-600 border-amber-100",
  soon: "bg-amber-100 text-amber-700 border-amber-200",
  warning: "bg-blue-50 text-blue-600 border-blue-200",
  normal: "bg-slate-50 text-slate-600 border-slate-200",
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

function formatDate(dateStr) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString();
}

function getUrgency(days) {
  if (days < 0) return { label: "OVERDUE", color: URGENCY_COLORS.overdue };
  if (days <= 3) return { label: "CRITICAL", color: URGENCY_COLORS.critical };
  if (days <= 7) return { label: "URGENT", color: URGENCY_COLORS.urgent };
  if (days <= 14) return { label: "SOON", color: URGENCY_COLORS.soon };
  if (days <= 30) return { label: "WARNING", color: URGENCY_COLORS.warning };
  return { label: "NORMAL", color: URGENCY_COLORS.normal };
}

export default function ExpiryAlerts() {
  const { user } = useAuth();
  const [alerts, setAlerts] = useState([]);
  const [expiring, setExpiring] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [newAlert, setNewAlert] = useState(null);
  const socketRef = useRef(null);
  const alertTimerRef = useRef(null);

  const fetchData = async () => {
    setLoading(true);
    setError("");
    try {
      const results = await Promise.allSettled([
        api.get("/expiry-alerts"),
        api.get("/expiry-alerts/expiring?days=30"),
        api.get("/expiry-alerts/stats"),
      ]);
      const [aRes, eRes, sRes] = results;

      if (aRes.status === "fulfilled") {
        setAlerts(Array.isArray(aRes.value.data?.alerts) ? aRes.value.data.alerts : []);
      }
      if (eRes.status === "fulfilled") {
        setExpiring(Array.isArray(eRes.value.data?.expiring) ? eRes.value.data.expiring : []);
      }
      if (sRes.status === "fulfilled") {
        setStats(sRes.value.data?.stats || {});
      }
      const failed = results.find((r) => r.status === "rejected");
      if (failed) {
        setError(getApiErrorMessage(failed.reason, "Failed to load expiry data"));
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load expiry data"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();

    const socket = getSocket();
    socketRef.current = socket;

    const handler = (alert) => {
      if (!alert) return;
      setNewAlert(alert);
      setAlerts((prev) => {
        const next = [alert, ...prev];
        return next.slice(0, 10);
      });
      clearTimeout(alertTimerRef.current);
      alertTimerRef.current = setTimeout(() => setNewAlert(null), 10000);
    };

    socket.on("expiry_alert", handler);
    return () => {
      socket.off("expiry_alert", handler);
      clearTimeout(alertTimerRef.current);
      socketRef.current = null;
    };
  }, []);

  const handleRefetch = () => {
    fetchData();
  };

  const dismissNewAlert = () => {
    setNewAlert(null);
  };

  const getStatusCount = (key) => {
    switch (key) {
      case "revenue_license_expiring":
        return expiring.filter((e) => e.alert_type === "revenue_license").length;
      case "emission_test_expiring":
        return expiring.filter((e) => e.alert_type === "emission_test").length;
      case "driving_license_expiring":
        return expiring.filter((e) => e.alert_type === "driving_license").length;
      case "overdue":
        return expiring.filter((e) => e.days_until_expiry < 0).length;
      case "critical":
        return expiring.filter((e) => e.days_until_expiry >= 0 && e.days_until_expiry <= 3).length;
      case "urgent":
        return expiring.filter((e) => e.days_until_expiry >= 4 && e.days_until_expiry <= 7).length;
      case "soon":
        return expiring.filter((e) => e.days_until_expiry >= 8 && e.days_until_expiry <= 14).length;
      case "warning":
        return expiring.filter((e) => e.days_until_expiry >= 15 && e.days_until_expiry <= 30).length;
      default:
        return 0;
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 p-6 lg:p-8">
      {/* ── Header ── */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            Compliance & Alerts
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Document Expiry Alerts
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Monitor expiring revenue licenses, emission tests, and driving licenses.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start rounded-2xl border border-slate-200/60 bg-white py-2 pl-2 pr-5 shadow-sm sm:self-auto">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-slate-600 to-slate-900 text-xs font-semibold text-white">
            {initialsOf(user?.name)}
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-slate-800">{user?.name}</p>
            <p className="text-xs font-medium capitalize text-slate-400">{user?.role}</p>
          </div>
        </div>
      </header>

      {/* ── Real-time Alert Toast ── */}
      {newAlert && (
        <div
          className="fixed top-6 right-6 z-50 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4 shadow-xl animate-in slide-in-from-right"
          role="alert"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <Bell size={20} />
          </div>
          <div className="text-sm">
            <h4 className="font-semibold text-emerald-900">New Expiry Alert</h4>
            <p className="mt-1 text-emerald-800">
              {newAlert.reference || newAlert.entity_id} — {newAlert.alert_type} expires in{" "}
              <span className="font-bold">{newAlert.days_until_expiry} day(s)</span>
              from now.
            </p>
          </div>
          <button
            onClick={dismissNewAlert}
            className="ml-2 shrink-0 text-emerald-400 hover:text-emerald-600 transition-colors"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* ── KPI Metrics ── */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-4">
        <Card className="flex items-center gap-4">
          <div className="rounded-xl p-3 bg-blue-50 text-blue-600">
            <Calendar size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? (
                <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" />
              ) : (
                stats.revenue_license_expiring ?? getStatusCount("revenue_license_expiring")
              )}
            </p>
            <p className="text-sm font-medium text-slate-500">Revenue Licenses</p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <div className="rounded-xl p-3 bg-green-50 text-green-600">
            <Users size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? (
                <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" />
              ) : (
                stats.emission_test_expiring ?? getStatusCount("emission_test_expiring")
              )}
            </p>
            <p className="text-sm font-medium text-slate-500">Emission Tests</p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <div className="rounded-xl p-3 bg-purple-50 text-purple-600">
            <Calendar size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? (
                <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" />
              ) : (
                stats.driving_license_expiring ?? getStatusCount("driving_license_expiring")
              )}
            </p>
            <p className="text-sm font-medium text-slate-500">Driving Licenses</p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <div className="rounded-xl p-3 bg-red-50 text-red-600">
            <AlertTriangle size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? (
                <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" />
              ) : (
                stats.overdue ?? getStatusCount("overdue")
              )}
            </p>
            <p className="text-sm font-medium text-slate-500">Overdue</p>
          </div>
        </Card>
      </section>

      {/* ── Urgency Breakdown ── */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-4">
            <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <AlertTriangle size={18} className="text-amber-500" />
              Urgency Breakdown
            </h3>
            <Button variant="secondary" size="sm" onClick={handleRefetch} disabled={loading}>
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            </Button>
          </div>
          <div className="space-y-3">
            {[
              { key: "critical", label: "Critical (1-3 days)", color: URGENCY_COLORS.critical },
              { key: "urgent", label: "Urgent (4-7 days)", color: URGENCY_COLORS.urgent },
              { key: "soon", label: "Soon (8-14 days)", color: URGENCY_COLORS.soon },
              { key: "warning", label: "Warning (15-30 days)", color: URGENCY_COLORS.warning },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between">
                <span className="text-sm text-slate-600">{item.label}</span>
                <span className={`text-xs font-semibold px-2 py-1 rounded ${item.color}`}>
                  {getStatusCount(item.key)}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-4">
            <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Bell size={18} className="text-red-500" />
              Overdue Documents
            </h3>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-600">Overdue Revenue Licenses</span>
              <span className={`text-xs font-semibold px-2 py-1 rounded ${URGENCY_COLORS.overdue}`}>
                {expiring.filter((e) => e.alert_type === "revenue_license" && e.days_until_expiry < 0).length}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-600">Overdue Emission Tests</span>
              <span className={`text-xs font-semibold px-2 py-1 rounded ${URGENCY_COLORS.overdue}`}>
                {expiring.filter((e) => e.alert_type === "emission_test" && e.days_until_expiry < 0).length}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-600">Overdue Driving Licenses</span>
              <span className={`text-xs font-semibold px-2 py-1 rounded ${URGENCY_COLORS.overdue}`}>
                {expiring.filter((e) => e.alert_type === "driving_license" && e.days_until_expiry < 0).length}
              </span>
            </div>
          </div>
        </Card>
      </section>

      {/* ── Error Banner ── */}
      {error && (
        <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <button
            onClick={handleRefetch}
            className="inline-flex items-center gap-1.5 self-start rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 sm:self-auto"
          >
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {/* ── Expiring Documents List ── */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Calendar size={18} className="text-slate-400" />
            Expiring Documents (Next 30 Days)
          </h2>
        </div>

        <Card padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-left divide-y divide-slate-100">
              <thead>
                <tr className="bg-slate-50">
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Entity
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Alert Type
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Expiry Date
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Days Left
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Recipient
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Urgency
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan="6" className="px-6 py-12 text-center text-sm text-slate-400">
                      Loading expiring documents…
                    </td>
                  </tr>
                ) : expiring.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="px-6 py-12 text-center text-sm text-slate-400">
                      No documents expiring in the next 30 days.
                    </td>
                  </tr>
                ) : (
                  expiring.map((e) => {
                    const urgency = getUrgency(e.days_until_expiry);
                    const typeConf = ALERT_TYPES[e.alert_type] || {
                      label: e.alert_type || "Alert",
                      icon: AlertTriangle,
                      color: "bg-slate-50 text-slate-600 border-slate-200",
                    };
                    return (
                      <tr
                        key={`${e.entity_type}-${e.entity_id}-${e.alert_type}`}
                        className="hover:bg-slate-50/60 transition-colors"
                      >
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div
                              className={`h-8 w-8 rounded-lg flex items-center justify-center ${typeConf.color} text-xs font-semibold`}
                            >
                              <typeConf.icon size={16} />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-slate-800">
                                {e.reference || e.entity_id}
                              </p>
                              <p className="text-xs text-slate-500 capitalize">
                                {e.entity_type} · {e.owner_name || ""}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`flex items-center gap-1.5 text-xs font-semibold capitalize ${typeConf.color.replace("bg-", "text-").replace("-50", "-600")}`}>
                            {typeConf.label}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-600 font-mono">
                          {formatDate(e.expiry_date)}
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`font-mono text-sm font-bold ${
                              urgency.color.includes("red")
                                ? "text-red-600"
                                : urgency.color.includes("amber")
                                ? "text-amber-600"
                                : "text-slate-600"
                            }`}
                          >
                            {e.days_until_expiry < 0
                              ? `Overdue by ${Math.abs(e.days_until_expiry)}`
                              : e.days_until_expiry === 0
                              ? "Expires today"
                              : `${e.days_until_expiry} days`}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-600">
                          {e.recipient || "—"}
                        </td>
                        <td className="px-6 py-4">
                          <span className={`text-xs font-bold px-2 py-1 rounded ${urgency.color}`}>
                            {urgency.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      {/* ── Recent Alerts Sent ── */}
      <section className="mt-8">
        <div className="flex items-center justify-between mb-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Bell size={18} className="text-slate-400" />
            Recent Alerts Sent
          </h2>
        </div>

        <Card padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-left divide-y divide-slate-100">
              <thead>
                <tr className="bg-slate-50">
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Entity
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Alert Type
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Channel
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Sent At
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan="5" className="px-6 py-12 text-center text-sm text-slate-400">
                      Loading alerts…
                    </td>
                  </tr>
                ) : alerts.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="px-6 py-12 text-center text-sm text-slate-400">
                      No alerts have been sent yet.
                    </td>
                  </tr>
                ) : (
                  alerts.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-6 py-4 text-sm text-slate-800">
                        {a.entity_type === "driver" ? a.reference || "Driver" : a.reference || "Lorry"}
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-600 capitalize">
                        {a.alert_type ? String(a.alert_type).replace("_", " ") : "—"}
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-600 capitalize">
                        {a.channel}
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-600 font-mono">
                        {new Date(a.sent_at).toLocaleString()}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            a.delivered ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
                          }`}
                        >
                          {a.delivered ? "Delivered" : "Pending"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </section>
    </div>
  );
}