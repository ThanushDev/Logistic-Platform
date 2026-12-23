import { useState, useEffect } from "react";
import { Truck, Plus, Edit, Trash2, Save, X, MapPin, Calendar, RefreshCw } from "lucide-react";
import api, { getApiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";

const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors duration-200 focus:border-slate-400 focus:ring-4 focus:ring-slate-950/5";

const LORRY_STATUSES = [
  { key: "active", label: "Active", color: "bg-emerald-100 text-emerald-700" },
  { key: "maintenance", label: "Maintenance", color: "bg-amber-100 text-amber-700" },
  { key: "retired", label: "Retired", color: "bg-slate-100 text-slate-700" },
  { key: "in_transit", label: "In Transit", color: "bg-blue-100 text-blue-700" },
];

const TRAILER_SIZES = ["20ft", "40ft", "40ft HC", "45ft", "Other"];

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

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((d - today) / (1000 * 60 * 60 * 24));
}

export default function Lorries() {
  const { user } = useAuth();
  const [lorries, setLorries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openForm, setOpenForm] = useState(false);
  const [editing, setEditing] = useState(false);
  const [currentLorry, setCurrentLorry] = useState(null);

  // Form state
  const [regNo, setRegNo] = useState("");
  const [chassisNo, setChassisNo] = useState("");
  const [trailerSize, setTrailerSize] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [revenueExpiry, setRevenueExpiry] = useState("");
  const [emissionExpiry, setEmissionExpiry] = useState("");
  const [status, setStatus] = useState("active");

  const fetchLorries = async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/lorries");
      setLorries(Array.isArray(data?.lorries) ? data.lorries : []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load lorries"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLorries();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!regNo.trim() || !chassisNo.trim() || !ownerName.trim() || !ownerPhone.trim() || !revenueExpiry || !emissionExpiry) {
      setError("All required fields must be filled");
      return;
    }

    try {
      if (editing && currentLorry) {
        await api.patch(`/lorries/${currentLorry.id}`, {
          trailer_size: trailerSize || undefined,
          owner_name: ownerName,
          owner_phone: ownerPhone,
          revenue_license_expiry: revenueExpiry,
          emission_test_expiry: emissionExpiry,
          status,
        });
      } else {
        await api.post("/lorries", {
          registration_number: regNo.trim().toUpperCase(),
          chassis_number: chassisNo.trim().toUpperCase(),
          trailer_size: trailerSize || null,
          owner_name: ownerName,
          owner_phone: ownerPhone,
          revenue_license_expiry: revenueExpiry,
          emission_test_expiry: emissionExpiry,
        });
      }
      setOpenForm(false);
      setEditing(false);
      setCurrentLorry(null);
      resetForm();
      await fetchLorries();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to save lorry"));
    }
  };

  const handleEdit = (lorry) => {
    setEditing(true);
    setCurrentLorry(lorry);
    setRegNo(lorry.registration_number);
    setChassisNo(lorry.chassis_number);
    setTrailerSize(lorry.trailer_size || "");
    setOwnerName(lorry.owner_name);
    setOwnerPhone(lorry.owner_phone);
    setRevenueExpiry(lorry.revenue_license_expiry ? String(lorry.revenue_license_expiry).slice(0, 10) : "");
    setEmissionExpiry(lorry.emission_test_expiry ? String(lorry.emission_test_expiry).slice(0, 10) : "");
    setStatus(lorry.status);
    setOpenForm(true);
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this lorry?")) return;
    try {
      await api.delete(`/lorries/${id}`);
      await fetchLorries();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to delete lorry"));
    }
  };

  const resetForm = () => {
    setRegNo("");
    setChassisNo("");
    setTrailerSize("");
    setOwnerName("");
    setOwnerPhone("");
    setRevenueExpiry("");
    setEmissionExpiry("");
    setStatus("active");
  };

  const getStatusCount = (s) => lorries.filter((l) => l.status === s).length;
  const expiringSoon = lorries.filter((l) => {
    const days = daysUntil(l.revenue_license_expiry);
    return days != null && days <= 30 && days >= 0;
  }).length;
  const expiredRevenue = lorries.filter((l) => {
    const days = daysUntil(l.revenue_license_expiry);
    return days != null && days < 0;
  }).length;
  const expiredEmission = lorries.filter((l) => {
    const days = daysUntil(l.emission_test_expiry);
    return days != null && days < 0;
  }).length;

  return (
    <div className="mx-auto max-w-7xl space-y-8 p-6 lg:p-8">
      {/* ── Header ── */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            Fleet Management
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Lorry Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage agency lorries, registration, ownership, and document expiries.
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
            <Truck size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" /> : lorries.length}
            </p>
            <p className="text-sm font-medium text-slate-500">Total Lorries</p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <div className="rounded-xl p-3 bg-emerald-50 text-emerald-600">
            <MapPin size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" /> : getStatusCount("active")}
            </p>
            <p className="text-sm font-medium text-slate-500">Active</p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <div className="rounded-xl p-3 bg-amber-50 text-amber-600">
            <Calendar size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" /> : expiringSoon}
            </p>
            <p className="text-sm font-medium text-slate-500">Docs Expiring Soon</p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <div className="rounded-xl p-3 bg-red-50 text-red-600">
            <Truck size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" /> : expiredRevenue + expiredEmission}
            </p>
            <p className="text-sm font-medium text-slate-500">Expired Documents</p>
          </div>
        </Card>
      </section>

      {/* ── Error Banner ── */}
      {error && (
        <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <button
            onClick={fetchLorries}
            className="inline-flex items-center gap-1.5 self-start rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 sm:self-auto"
          >
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {/* ── Lorry List ── */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Truck size={18} className="text-slate-400" />
            All Lorries
          </h2>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setEditing(false);
              setCurrentLorry(null);
              resetForm();
              setOpenForm(true);
            }}
          >
            <Plus size={16} />
            Add Lorry
          </Button>
        </div>

        <Card padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-left divide-y divide-slate-100">
              <thead>
                <tr className="bg-slate-50">
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Reg. Number
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Chassis Number
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Trailer Size
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Owner Name
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Owner Phone
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Rev. License
                  </th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Emission Test
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan="9" className="px-6 py-12 text-center text-sm text-slate-400">
                      Loading lorries…
                    </td>
                  </tr>
                ) : lorries.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="px-6 py-12 text-center text-sm text-slate-400">
                      No lorries found. Add one to get started.
                    </td>
                  </tr>
                ) : (
                  lorries.map((l) => {
                    const revDays = daysUntil(l.revenue_license_expiry);
                    const emiDays = daysUntil(l.emission_test_expiry);
                    const revOverdue = revDays != null && revDays < 0;
                    const emiOverdue = emiDays != null && emiDays < 0;
                    const revSoon = revDays != null && revDays >= 0 && revDays <= 30;
                    const emiSoon = emiDays != null && emiDays >= 0 && emiDays <= 30;

                    return (
                      <tr key={l.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-6 py-4 font-mono text-sm font-semibold text-slate-800">
                          {l.registration_number}
                        </td>
                        <td className="px-6 py-4 font-mono text-xs text-slate-600">
                          {l.chassis_number}
                        </td>
                        <td className="px-6 py-4 text-xs text-slate-600">
                          {l.trailer_size || "—"}
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-800">{l.owner_name}</td>
                        <td className="px-6 py-4 text-sm text-slate-600">{l.owner_phone}</td>
                        <td className="px-6 py-4">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                              LORRY_STATUSES.find((st) => st.key === l.status)?.color || "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {l.status.replace("_", " ")}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`font-mono text-xs ${
                              revOverdue ? "text-red-600 font-bold" : revSoon ? "text-amber-600 font-semibold" : "text-slate-600"
                            }`}
                          >
                            {formatDate(l.revenue_license_expiry)}
                            {revOverdue ? " (OVERDUE)" : revSoon ? ` (${revDays} days)` : ""}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`font-mono text-xs ${
                              emiOverdue ? "text-red-600 font-bold" : emiSoon ? "text-amber-600 font-semibold" : "text-slate-600"
                            }`}
                          >
                            {formatDate(l.emission_test_expiry)}
                            {emiOverdue ? " (OVERDUE)" : emiSoon ? ` (${emiDays} days)` : ""}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <Button variant="secondary" size="sm" className="p-2" onClick={() => handleEdit(l)}>
                            <Edit size={14} />
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            className="p-2 text-red-500 hover:bg-red-50"
                            onClick={() => handleDelete(l.id)}
                          >
                            <Trash2 size={14} />
                          </Button>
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

      {/* ── Add/Edit Lorry Form ── */}
      {openForm && (
        <Card className="lg:max-w-md mx-auto mt-8">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-6">
            <h3 className="text-lg font-bold text-slate-900">{editing ? "Edit Lorry" : "Add New Lorry"}</h3>
            <Button variant="secondary" size="sm" onClick={() => { setOpenForm(false); setEditing(false); setCurrentLorry(null); resetForm(); }}>
              <X size={16} />
            </Button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-600 uppercase">Registration Number *</label>
                <input
                  value={regNo}
                  onChange={(e) => setRegNo(e.target.value)}
                  placeholder="e.g. LKA-1234"
                  className={inputCls}
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-600 uppercase">Chassis Number *</label>
                <input
                  value={chassisNo}
                  onChange={(e) => setChassisNo(e.target.value)}
                  placeholder="e.g. CH123456789"
                  className={inputCls}
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-600 uppercase">Trailer Size</label>
                <select
                  value={trailerSize}
                  onChange={(e) => setTrailerSize(e.target.value)}
                  className={`${inputCls} bg-white`}
                >
                  <option value="">Select trailer size</option>
                  {TRAILER_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-600 uppercase">Owner Name *</label>
                <input
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Owner full name"
                  className={inputCls}
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-600 uppercase">Owner Phone *</label>
                <input
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  type="tel"
                  placeholder="+94 77 123 4567"
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-600 uppercase">Revenue License Expiry *</label>
                  <input
                    type="date"
                    value={revenueExpiry}
                    onChange={(e) => setRevenueExpiry(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-600 uppercase">Emission Test Expiry *</label>
                  <input
                    type="date"
                    value={emissionExpiry}
                    onChange={(e) => setEmissionExpiry(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-600 uppercase">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className={`${inputCls} bg-white`}
                >
                  {LORRY_STATUSES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <Button variant="secondary" size="sm" onClick={() => { setOpenForm(false); setEditing(false); setCurrentLorry(null); resetForm(); }}>
                Cancel
              </Button>
              <Button type="submit">
                {editing ? <Save size={16} /> : <Plus size={16} />}
                {editing ? "Update Lorry" : "Create Lorry"}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}