import { useState } from "react";
import { AlertTriangle, CheckCircle2, Building2 } from "lucide-react";
import api, { getApiErrorMessage } from "../services/api";
import Modal from "../components/Modal";
import CopyField from "../components/CopyField";
import Button from "../components/ui/Button";
import { PLAN_DAYS, planLabel, formatDate } from "../utils/status";

const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors duration-200 focus:border-slate-400 focus:ring-4 focus:ring-slate-950/5";

const labelCls = "mb-1.5 block text-sm font-medium text-slate-700";

const INITIAL_FORM = {
  name: "",
  contact_email: "",
  phone: "",
  owner_name: "",
  owner_email: "",
  plan: "starter",
  max_drivers: 10,
  max_vehicles: 10,
  notes: "",
};

export default function CreateAgencyModal({ onClose, onCreated }) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const setField = (key) => (e) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!form.name.trim() || !form.contact_email.trim() || !form.owner_email.trim()) {
      setError("Agency name, contact email and owner email are required");
      return;
    }
    const maxDrivers = Number(form.max_drivers);
    const maxVehicles = Number(form.max_vehicles);
    if (!Number.isInteger(maxDrivers) || maxDrivers <= 0 || !Number.isInteger(maxVehicles) || maxVehicles <= 0) {
      setError("Driver and vehicle limits must be positive whole numbers");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post("/admin/agencies", {
        name: form.name.trim(),
        contact_email: form.contact_email.trim(),
        phone: form.phone.trim() || null,
        owner_name: form.owner_name.trim() || form.name.trim(),
        owner_email: form.owner_email.trim(),
        plan: form.plan,
        max_drivers: maxDrivers,
        max_vehicles: maxVehicles,
        notes: form.notes.trim() || null,
      });
      setResult(data);
      onCreated?.();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to create agency"));
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <Modal
        title="Agency created"
        subtitle="Share these credentials securely with the agency owner."
        onClose={onClose}
        maxWidth="max-w-xl"
        footer={
          <Button onClick={onClose}>Done</Button>
        }
      >
        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-emerald-600" />
            <div className="text-sm text-emerald-800">
              <p className="font-semibold">{result.agency?.name}</p>
              <p className="text-emerald-700">
                {planLabel(result.agency?.plan)} plan ·{" "}
                {result.agency?.max_drivers} drivers · {result.agency?.max_vehicles} vehicles
              </p>
              <p className="mt-1 text-xs text-emerald-700">
                Owner: {result.owner?.name} ({result.owner?.email})
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
            <p>
              <span className="font-semibold">Copy these now.</span> The licence key and
              temporary password are shown only once and cannot be recovered later.
            </p>
          </div>

          <CopyField label="Licence key" value={result.licence_key} />
          <CopyField label="Temporary owner password" value={result.temporary_password} />

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-500">
            On first sign-in the owner is forced to change the temporary password, then
            enters this licence key to activate the agency. Activation starts the{" "}
            {PLAN_DAYS[result.agency?.plan] || 30}-day licence period (until{" "}
            {formatDate(
              new Date(
                Date.now() +
                  (PLAN_DAYS[result.agency?.plan] || 30) * 24 * 60 * 60 * 1000
              )
            )}
            ).
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Create agency"
      subtitle="Set up a new agency workspace with its owner account and licence key."
      onClose={onClose}
      maxWidth="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="create-agency-form" disabled={busy} className="gap-2">
            <Building2 size={15} />
            {busy ? "Creating..." : "Create agency"}
          </Button>
        </>
      }
    >
      <form id="create-agency-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-600">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={labelCls}>Agency name *</label>
            <input
              value={form.name}
              onChange={setField("name")}
              placeholder="e.g. Lanka Freight Movers (Pvt) Ltd"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Contact email *</label>
            <input
              type="email"
              value={form.contact_email}
              onChange={setField("contact_email")}
              placeholder="ops@agency.com"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Phone</label>
            <input
              value={form.phone}
              onChange={setField("phone")}
              placeholder="+94 77 000 0000"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Owner name</label>
            <input
              value={form.owner_name}
              onChange={setField("owner_name")}
              placeholder="Defaults to agency name"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Owner email *</label>
            <input
              type="email"
              value={form.owner_email}
              onChange={setField("owner_email")}
              placeholder="owner@agency.com"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Plan</label>
            <select value={form.plan} onChange={setField("plan")} className={inputCls}>
              <option value="starter">Starter · 30 days</option>
              <option value="growth">Growth · 90 days</option>
              <option value="enterprise">Enterprise · 365 days</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Max drivers</label>
              <input
                type="number"
                min="1"
                value={form.max_drivers}
                onChange={setField("max_drivers")}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Max vehicles</label>
              <input
                type="number"
                min="1"
                value={form.max_vehicles}
                onChange={setField("max_vehicles")}
                className={inputCls}
              />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Notes (internal)</label>
            <textarea
              value={form.notes}
              onChange={setField("notes")}
              rows={2}
              placeholder="Optional internal notes"
              className={inputCls}
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
