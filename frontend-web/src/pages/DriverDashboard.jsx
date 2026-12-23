import { useState, useEffect, useCallback } from "react";
import { Route, Clock, Truck, AlertCircle, RefreshCw } from "lucide-react";
import api, { getApiErrorMessage } from "../services/api";

export default function DriverDashboard() {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchTrips = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/trips");
      setTrips(Array.isArray(data?.trips) ? data.trips : []);
    } catch (err) {
      setTrips([]);
      setError(getApiErrorMessage(err, "Failed to load trips"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTrips();
  }, [fetchTrips]);

  const isActive = (status) => status === "in_progress" || status === "active";
  const isPlanned = (status) => status === "planned" || status === "scheduled";

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold text-slate-800">My Trips</h1>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-4 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-red-600 mb-2" />
          <p className="text-sm text-red-700 mb-3">{error}</p>
          <button
            onClick={fetchTrips}
            className="inline-flex items-center gap-2 bg-slate-900 text-white px-4 py-2 rounded-lg hover:bg-slate-800 transition-colors text-sm"
          >
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { label: "Active Trips", value: trips.filter((t) => isActive(t.status)).length, icon: Route, color: "text-green-500" },
          { label: "Planned", value: trips.filter((t) => isPlanned(t.status)).length, icon: Clock, color: "text-blue-500" },
          { label: "Completed", value: trips.filter((t) => t.status === "completed").length, icon: Truck, color: "text-slate-500" },
        ].map((m) => (
          <div key={m.label} className="bg-white rounded-xl border border-slate-200 p-5 flex items-center gap-4 shadow-sm">
            <div className={`p-3 rounded-lg bg-slate-100 ${m.color}`}><m.icon size={22} /></div>
            <div>
              <p className="text-2xl font-bold text-slate-800">
                {loading ? <span className="inline-block h-8 w-10 animate-pulse rounded bg-slate-200" /> : m.value}
              </p>
              <p className="text-sm text-slate-500">{m.label}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-slate-700">Assigned Trips</h2>
        </div>
        {loading ? (
          <p className="px-5 py-8 text-sm text-slate-400 text-center">Loading trips…</p>
        ) : trips.length === 0 ? (
          <p className="px-5 py-8 text-sm text-slate-400 text-center">
            {error ? "Unable to load trips." : "No trips assigned yet."}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {trips.map((t) => (
              <div key={t.id} className="px-5 py-3.5 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-800">Trip {String(t.id ?? "").slice(0, 8)}</p>
                  <p className="text-xs text-slate-400">
                    {t.status} · {t.truck_id != null ? String(t.truck_id).slice(0, 8) : "—"}
                  </p>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                  isActive(t.status) ? "bg-green-100 text-green-700" :
                  isPlanned(t.status) ? "bg-blue-100 text-blue-700" :
                  "bg-slate-100 text-slate-600"
                }`}>{t.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
