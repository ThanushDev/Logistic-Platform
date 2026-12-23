import { useState, useEffect } from "react";
import { Truck, Users, Plus, Edit, Trash2, Save, X, Clock, ArrowRight, Link, RefreshCw } from "lucide-react";
import api, { getApiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";

const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors duration-200 focus:border-slate-400 focus:ring-4 focus:ring-slate-950/5";

const ASSIGNMENT_STATUSES = [
  { key: "planned", label: "Planned", color: "bg-blue-100 text-blue-700" },
  { key: "active", label: "Active", color: "bg-emerald-100 text-emerald-700" },
  { key: "completed", label: "Completed", color: "bg-slate-100 text-slate-700" },
  { key: "cancelled", label: "Cancelled", color: "bg-rose-100 text-rose-700" },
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

export default function TripAssignment() {
  const { user } = useAuth();
  const [assignments, setAssignments] = useState([]);
  const [availableLorries, setAvailableLorries] = useState([]);
  const [availableDrivers, setAvailableDrivers] = useState([]);
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openForm, setOpenForm] = useState(false);
  const [editing, setEditing] = useState(false);
  const [currentAssignment, setCurrentAssignment] = useState(null);

  // Form state
  const [tripId, setTripId] = useState("");
  const [lorryId, setLorryId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [notes, setNotes] = useState("");
  const [assignStatus, setAssignStatus] = useState("planned");

  const fetchData = async () => {
    setLoading(true);
    setError("");
    try {
      const results = await Promise.allSettled([
        api.get("/trip-assignments"),
        api.get("/trip-assignments/available/lorries"),
        api.get("/trip-assignments/available/drivers"),
        api.get("/trips"),
      ]);
      const [aRes, lRes, dRes, tRes] = results;

      if (aRes.status === "fulfilled") {
        setAssignments(Array.isArray(aRes.value.data?.trip_assignments) ? aRes.value.data.trip_assignments : []);
      }
      if (lRes.status === "fulfilled") {
        setAvailableLorries(Array.isArray(lRes.value.data?.lorries) ? lRes.value.data.lorries : []);
      }
      if (dRes.status === "fulfilled") {
        setAvailableDrivers(Array.isArray(dRes.value.data?.drivers) ? dRes.value.data.drivers : []);
      }
      if (tRes.status === "fulfilled") {
        setTrips(Array.isArray(tRes.value.data?.trips) ? tRes.value.data.trips : []);
      }
      const failed = results.find((r) => r.status === "rejected");
      if (failed) {
        setError(getApiErrorMessage(failed.reason, "Failed to load data"));
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load data"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!tripId || !lorryId || !driverId) {
      setError("Trip, lorry, and driver are all required");
      return;
    }

    try {
      if (editing && currentAssignment) {
        await api.patch(`/trip-assignments/${currentAssignment.id}`, {
          status: assignStatus,
          notes: notes || undefined,
        });
      } else {
        await api.post("/trip-assignments", {
          trip_id: tripId,
          lorry_id: lorryId,
          driver_id: driverId,
          notes: notes || null,
        });
      }
      setOpenForm(false);
      setEditing(false);
      setCurrentAssignment(null);
      resetForm();
      await fetchData();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to save assignment"));
    }
  };

  const handleEdit = (assignment) => {
    setEditing(true);
    setCurrentAssignment(assignment);
    // tripId not editable after creation
    setLorryId(assignment.lorry_id);
    setDriverId(assignment.driver_id);
    setNotes(assignment.notes || "");
    setAssignStatus(assignment.status);
    setOpenForm(true);
  };

  const handleStatusChange = async (id, newStatus) => {
    if (!window.confirm(`Mark this assignment as ${newStatus}?`)) return;
    try {
      await api.patch(`/trip-assignments/${id}`, { status: newStatus });
      await fetchData();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to update status"));
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this assignment?")) return;
    try {
      await api.delete(`/trip-assignments/${id}`);
      await fetchData();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to delete assignment"));
    }
  };

  const resetForm = () => {
    setTripId("");
    setLorryId("");
    setDriverId("");
    setNotes("");
    setAssignStatus("planned");
  };

  const activeAssignments = assignments.filter((a) => a.status === "planned" || a.status === "active");

  return (
    <div className="mx-auto max-w-7xl space-y-8 p-6 lg:p-8">
      {/* ── Header ── */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            Dispatch Management
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Trip Assignments
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Dynamically assign drivers to lorries for specific trips.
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

      {/* ── KPI Metrics ── */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-4">
        <Card className="flex items-center gap-4">
          <div className="rounded-xl p-3 bg-blue-50 text-blue-600">
            <Clock size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" /> : assignments.length}
            </p>
            <p className="text-sm font-medium text-slate-500">Total Assignments</p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <div className="rounded-xl p-3 bg-emerald-50 text-emerald-600">
            <ArrowRight size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" /> : activeAssignments.length}
            </p>
            <p className="text-sm font-medium text-slate-500">Active / Planned</p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <div className="rounded-xl p-3 bg-amber-50 text-amber-600">
            <Truck size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" /> : availableLorries.length}
            </p>
            <p className="text-sm font-medium text-slate-500">Available Lorries</p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <div className="rounded-xl p-3 bg-blue-50 text-blue-600">
            <Users size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" /> : availableDrivers.length}
            </p>
            <p className="text-sm font-medium text-slate-500">Available Drivers</p>
          </div>
        </Card>
      </section>

      {/* ── Error Banner ── */}
      {error && (
        <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <button
            onClick={fetchData}
            className="inline-flex items-center gap-1.5 self-start rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 sm:self-auto"
          >
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {/* ── Create Assignment Form ── */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Link size={18} className="text-slate-400" />
            {editing ? "Edit Assignment" : "Create New Assignment"}
          </h2>
          <Button variant="secondary" size="sm" onClick={() => { setEditing(false); setCurrentAssignment(null); resetForm(); setOpenForm(false); }}>
            <X size={16} />
          </Button>
        </div>

        {openForm && (
          <Card className="lg:max-w-lg mx-auto mt-4">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-600 uppercase">Select Trip *</label>
                  <select
                    value={tripId}
                    onChange={(e) => setTripId(e.target.value)}
                    disabled={editing}
                    className={`${inputCls} bg-white`}
                  >
                    <option value="">Select a trip</option>
                    {trips.map((t) => (
                      <option key={t.id} value={t.id}>
                        Trip {String(t.id ?? "").slice(0, 8)} · {t.status}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-600 uppercase">Select Lorry *</label>
                  <select
                    value={lorryId}
                    onChange={(e) => setLorryId(e.target.value)}
                    className={`${inputCls} bg-white`}
                  >
                    <option value="">Select an available lorry</option>
                    {availableLorries.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.registration_number} ({l.trailer_size || "N/A"})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-600 uppercase">Select Driver *</label>
                  <select
                    value={driverId}
                    onChange={(e) => setDriverId(e.target.value)}
                    className={`${inputCls} bg-white`}
                  >
                    <option value="">Select an available driver</option>
                    {availableDrivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.phone})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-600 uppercase">Status</label>
                  <select
                    value={assignStatus}
                    onChange={(e) => setAssignStatus(e.target.value)}
                    className={`${inputCls} bg-white`}
                  >
                    {ASSIGNMENT_STATUSES.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-600 uppercase">Notes</label>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                    placeholder="Assignment notes..."
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-3">
                <Button variant="secondary" size="sm" onClick={() => { setOpenForm(false); setEditing(false); setCurrentAssignment(null); resetForm(); }}>
                  Cancel
                </Button>
                <Button type="submit">
                  {editing ? <Save size={16} /> : <Plus size={16} />}
                  {editing ? "Update Assignment" : "Create Assignment"}
                </Button>
              </div>
            </form>
          </Card>
        )}

        {!openForm && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setEditing(false);
              setCurrentAssignment(null);
              resetForm();
              setOpenForm(true);
            }}
          >
            <Plus size={16} />
            Assign Lorry & Driver to Trip
          </Button>
        )}
      </section>

      {/* ── Active Assignments List ── */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Clock size={18} className="text-slate-400" />
            All Assignments
          </h2>
        </div>

        <Card padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-left divide-y divide-slate-100">
              <thead>
                <tr className="bg-slate-50">
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Trip</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Lorry</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Driver</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Notes</th>
                  <th className="px-6 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan="6" className="px-6 py-12 text-center text-sm text-slate-400">
                      Loading assignments…
                    </td>
                  </tr>
                ) : assignments.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="px-6 py-12 text-center text-sm text-slate-400">
                      No assignments found. Create one to get started.
                    </td>
                  </tr>
                ) : (
                  assignments.map((a) => {
                    const statusConf = ASSIGNMENT_STATUSES.find((s) => s.key === a.status);
                    return (
                      <tr key={a.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-6 py-4 text-sm text-slate-800">
                          Trip {String(a.trip_id ?? "").slice(0, 8)}
                        </td>
                        <td className="px-6 py-4 font-mono text-sm text-slate-600">
                          {a.lorry_reg_no || "—"}
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-800">
                          {a.driver_name || "—"}
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${statusConf?.color || "bg-slate-100 text-slate-700"}`}
                          >
                            {a.status ? String(a.status).replace("_", " ") : "—"}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-600 truncate" maxWidth="200">
                          {a.notes || "—"}
                        </td>
                        <td className="px-6 py-4 text-right">
                          {!editing && (
                            <div className="flex items-center gap-2">
                              {a.status === "planned" && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  className="p-2 text-emerald-600 hover:bg-emerald-50"
                                  onClick={() => handleStatusChange(a.id, "active")}
                                >
                                  Start
                                </Button>
                              )}
                              {(a.status === "planned" || a.status === "active") && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  className="p-2 text-slate-600 hover:bg-slate-100"
                                  onClick={() => handleEdit(a)}
                                >
                                  <Edit size={14} />
                                </Button>
                              )}
                              <Button
                                variant="secondary"
                                size="sm"
                                className="p-2 text-red-500 hover:bg-red-50"
                                onClick={() => handleDelete(a.id)}
                              >
                                <Trash2 size={14} />
                              </Button>
                            </div>
                          )}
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
    </div>
  );
}