import { useState, useEffect } from "react";
import { Users, Plus, Edit, Trash2, Save, Upload, Image, Calendar, MapPin, RefreshCw } from "lucide-react";
import api, { getApiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import Modal from "../components/Modal";

const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors duration-200 focus:border-slate-400 focus:ring-4 focus:ring-slate-950/5";

const DRIVER_STATUSES = [
  { key: "active", label: "Active", color: "bg-emerald-100 text-emerald-700" },
  { key: "on_leave", label: "On Leave", color: "bg-amber-100 text-amber-700" },
  { key: "suspended", label: "Suspended", color: "bg-slate-100 text-slate-700" },
  { key: "inactive", label: "Inactive", color: "bg-rose-100 text-rose-700" },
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

export default function Drivers() {
  const { user } = useAuth();
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openForm, setOpenForm] = useState(false);
  const [editing, setEditing] = useState(false);
  const [currentDriver, setCurrentDriver] = useState(null);

  // Form state
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [licenceFile, setLicenceFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [licenseExpiry, setLicenseExpiry] = useState("");
  const [status, setStatus] = useState("active");

  const fetchDrivers = async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/drivers");
      setDrivers(Array.isArray(data?.drivers) ? data.drivers : []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load drivers"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDrivers();
  }, []);

  const pickLicence = (file) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setFormError("Choose a JPG, PNG or WEBP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError("The image must be 5 MB or smaller.");
      return;
    }
    setFormError("");
    setLicenceFile(file);
    setPreview(URL.createObjectURL(file));
  };

  const closeForm = () => {
    if (saving) return;
    setOpenForm(false);
    setEditing(false);
    setCurrentDriver(null);
    resetForm();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError("");

    if (!name.trim() || !phone.trim() || !licenseExpiry) {
      setFormError("Enter the name, phone number and licence expiry date.");
      return;
    }

    const body = new FormData();
    body.append("name", name.trim());
    body.append("phone", phone.trim());
    body.append("license_expiry", licenseExpiry);
    if (editing) body.append("status", status);
    if (licenceFile) body.append("licence", licenceFile);
    const config = { headers: { "Content-Type": "multipart/form-data" }, timeout: 90000 };

    setSaving(true);
    try {
      if (editing && currentDriver) {
        await api.patch(`/drivers/${currentDriver.id}`, body, config);
      } else {
        await api.post("/drivers", body, config);
      }
      setOpenForm(false);
      setEditing(false);
      setCurrentDriver(null);
      resetForm();
      await fetchDrivers();
    } catch (err) {
      setFormError(getApiErrorMessage(err, "Failed to save driver"));
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (driver) => {
    setEditing(true);
    setCurrentDriver(driver);
    setName(driver.name);
    setPhone(driver.phone);
    setLicenceFile(null);
    setPreview(driver.driving_license_image_url || "");
    setFormError("");
    setLicenseExpiry(driver.license_expiry ? String(driver.license_expiry).slice(0, 10) : "");
    setStatus(driver.status);
    setOpenForm(true);
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this driver?")) return;
    try {
      await api.delete(`/drivers/${id}`);
      await fetchDrivers();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to delete driver"));
    }
  };

  const resetForm = () => {
    setName("");
    setPhone("");
    setLicenceFile(null);
    setPreview("");
    setFormError("");
    setLicenseExpiry("");
    setStatus("active");
  };

  const getStatusCount = (s) => drivers.filter((d) => d.status === s).length;
  const expiringSoon = drivers.filter((d) => {
    const days = daysUntil(d.license_expiry);
    return days != null && days <= 30 && days >= 0;
  }).length;
  const expired = drivers.filter((d) => {
    const days = daysUntil(d.license_expiry);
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
            Driver Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage agency drivers, licences, and document expiries.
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
            <Users size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" /> : drivers.length}
            </p>
            <p className="text-sm font-medium text-slate-500">Total Drivers</p>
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
            <p className="text-sm font-medium text-slate-500">Licenses Expiring Soon</p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <div className="rounded-xl p-3 bg-rose-50 text-rose-600">
            <Calendar size={22} />
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {loading ? <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" /> : expired}
            </p>
            <p className="text-sm font-medium text-slate-500">Expired Licenses</p>
          </div>
        </Card>
      </section>

      {/* ── Error Banner ── */}
      {error && (
        <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <button
            onClick={fetchDrivers}
            className="inline-flex items-center gap-1.5 self-start rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 sm:self-auto"
          >
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {/* ── Driver List ── */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Users size={18} className="text-slate-400" />
            All Drivers
          </h2>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setEditing(false);
              setCurrentDriver(null);
              resetForm();
              setOpenForm(true);
            }}
          >
            <Plus size={16} />
            Add Driver
          </Button>
        </div>

        <Card padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-left divide-y divide-slate-100">
              <thead>
                <tr className="bg-slate-50">
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Name</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Phone</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">License Image</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">License Expiry</th>
                  <th className="px-6 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan="6" className="px-6 py-12 text-center text-sm text-slate-400">
                      Loading drivers…
                    </td>
                  </tr>
                ) : drivers.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="px-6 py-12 text-center text-sm text-slate-400">
                      No drivers found. Add one to get started.
                    </td>
                  </tr>
                ) : (
                  drivers.map((d) => {
                    const days = daysUntil(d.license_expiry);
                    const overdue = days != null && days < 0;
                    const soon = days != null && days >= 0 && days <= 30;

                    return (
                      <tr key={d.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-6 py-4 text-sm font-semibold text-slate-800">{d.name}</td>
                        <td className="px-6 py-4 text-sm text-slate-600">{d.phone}</td>
                        <td className="px-6 py-4">
                          {d.driving_license_image_url ? (
                            <a href={d.driving_license_image_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-xs text-blue-600 hover:underline">
                              <Image size={14} /> View image
                            </a>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                              DRIVER_STATUSES.find((st) => st.key === d.status)?.color || "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {d.status.replace("_", " ")}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`font-mono text-xs ${overdue ? "text-red-600 font-bold" : soon ? "text-amber-600 font-semibold" : "text-slate-600"}`}>
                            {formatDate(d.license_expiry)}
                            {overdue ? " (OVERDUE)" : soon ? ` (${days} days)` : ""}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <Button variant="secondary" size="sm" className="p-2" onClick={() => handleEdit(d)}>
                            <Edit size={14} />
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            className="p-2 text-red-500 hover:bg-red-50"
                            onClick={() => handleDelete(d.id)}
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

      {openForm && (
        <Modal
          title={editing ? "Edit driver" : "Add driver"}
          subtitle="Contact details and driving licence"
          onClose={closeForm}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-slate-700">Full name</span>
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-slate-700">Phone number</span>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+94 77 123 4567" className={inputCls} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-slate-700">Licence expiry</span>
              <input type="date" value={licenseExpiry} onChange={(e) => setLicenseExpiry(e.target.value)} className={inputCls} />
            </label>
            </div>
            {editing && (
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-slate-700">Status</span>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>
                {DRIVER_STATUSES.map((s) => (
                  <option key={s.key} value={s.key}>{s.label}</option>
                ))}
              </select>
            </label>
            )}

            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                pickLicence(e.dataTransfer.files[0]);
              }}
              className="block cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center transition-colors hover:border-slate-500 focus-within:ring-4 focus-within:ring-slate-950/10"
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => pickLicence(e.target.files[0])}
              />
              {preview ? (
                <img src={preview} alt="Driving licence preview" className="mx-auto max-h-44 rounded-lg object-contain" />
              ) : (
                <Upload size={24} className="mx-auto text-slate-400" />
              )}
              <span className="mt-2 block text-sm font-medium text-slate-700">
                {preview ? "Change licence image" : "Upload licence image"}
              </span>
              <span className="block text-xs text-slate-500">Click or drop a JPG, PNG or WEBP, up to 5 MB</span>
            </label>

            {formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" size="sm" onClick={closeForm}>Cancel</Button>
              <Button type="submit" disabled={saving}>
                {editing ? <Save size={16} /> : <Plus size={16} />}
                {saving ? "Saving…" : editing ? "Save driver" : "Add driver"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}