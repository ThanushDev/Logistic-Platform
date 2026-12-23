import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Copy,
  Check,
  RefreshCw,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import api, { getApiErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import { formatDate } from "../utils/status";

const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors duration-200 focus:border-slate-400 focus:ring-4 focus:ring-slate-950/5";
const labelCls = "mb-1.5 block text-sm font-medium text-slate-700";

const ROLE_LABELS = {
  agency_owner: "Agency owner",
  dispatcher: "Dispatcher",
  driver: "Driver",
};

const ROLE_BADGES = {
  agency_owner: "bg-slate-900 text-white",
  dispatcher: "bg-blue-100 text-blue-700",
  driver: "bg-emerald-100 text-emerald-700",
};

const EMPTY_FORM = {
  role: "driver",
  name: "",
  email: "",
  phone: "",
  password: "",
  license_expiry: "",
  driving_license_image_url: "",
};

function TempPasswordBox({ email, password, onDismiss }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // The value is visible and selectable in the box.
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2 text-sm text-amber-800">
          <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-600" />
          <p>
            <span className="font-semibold">Account created. Copy this temporary password now.</span>{" "}
            It is shown only once and must be changed on first sign-in.
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss temporary password"
          className="cursor-pointer rounded p-1 text-amber-700 hover:bg-amber-100"
        >
          <X size={15} />
        </button>
      </div>
      <div className="flex items-stretch gap-2">
        <input
          readOnly
          value={password}
          onFocus={(e) => e.target.select()}
          className="min-w-0 flex-1 rounded-lg border border-amber-200 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none"
        />
        <button
          type="button"
          onClick={copy}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50"
        >
          {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="text-xs text-amber-700">
        Sign-in email: <span className="font-mono font-semibold">{email}</span>
      </p>
    </div>
  );
}

export default function StaffManagement() {
  const { user, agency } = useAuth();
  const isOwner = user?.role === "agency_owner";
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [createdSecret, setCreatedSecret] = useState(null);

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/users/staff");
      setStaff(Array.isArray(data?.staff) ? data.staff : []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load staff"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  const setField = (key) => (e) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
  };

  const openForm = (role) => {
    setForm({ ...EMPTY_FORM, role });
    setFormError("");
    setFormOpen(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!form.name.trim() || !form.email.trim()) {
      setFormError("Name and email are required");
      return;
    }
    if (form.role === "driver") {
      if (!form.phone.trim()) {
        setFormError("Phone is required for driver accounts");
        return;
      }
      if (!form.license_expiry) {
        setFormError("Driving licence expiry is required for driver accounts");
        return;
      }
    }
    if (form.password && (form.password.length < 8 || form.password.length > 72)) {
      setFormError("Password must be between 8 and 72 characters (or leave it blank to generate one)");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        role: form.role,
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || null,
      };
      if (form.password) payload.password = form.password;
      if (form.role === "driver") {
        payload.license_expiry = form.license_expiry;
        if (form.driving_license_image_url.trim()) {
          payload.driving_license_image_url = form.driving_license_image_url.trim();
        }
      }
      const { data } = await api.post("/users/staff", payload);
      if (data?.temporary_password) {
        setCreatedSecret({
          email: data.user?.email || form.email.trim(),
          password: data.temporary_password,
        });
      } else {
        setCreatedSecret(null);
      }
      setForm(EMPTY_FORM);
      setFormOpen(false);
      await fetchStaff();
    } catch (err) {
      setFormError(getApiErrorMessage(err, "Failed to create account"));
    } finally {
      setSaving(false);
    }
  };

  const maxDrivers = Number(agency?.max_drivers) || 0;
  const driverAccounts = staff.filter((s) => s.role === "driver").length;
  const changePending = staff.filter((s) => s.must_change_password).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            Account
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Team &amp; Accounts
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Dispatcher and driver logins for your agency. Driver accounts are linked to a
            driver record automatically.
          </p>
        </div>
        {isOwner && (
          <div className="flex flex-wrap gap-2 self-start sm:self-auto">
            <Button onClick={() => openForm("driver")} className="gap-2">
              <UserPlus size={16} /> New driver
            </Button>
            <Button
              variant="secondary"
              onClick={() => openForm("dispatcher")}
              className="gap-2"
            >
              <UserPlus size={16} /> New dispatcher
            </Button>
          </div>
        )}
      </header>

      {agency && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card className="flex items-center gap-3">
            <div className="rounded-xl bg-blue-50 p-2.5 text-blue-600">
              <Users size={20} />
            </div>
            <div>
              <p className="text-xl font-bold text-slate-900">{staff.length}</p>
              <p className="text-xs font-medium text-slate-500">Total accounts</p>
            </div>
          </Card>
          <Card className="flex items-center gap-3">
            <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-600">
              <Users size={20} />
            </div>
            <div>
              <p className="text-xl font-bold text-slate-900">
                {driverAccounts}
                <span className="text-sm font-medium text-slate-400"> / {maxDrivers}</span>
              </p>
              <p className="text-xs font-medium text-slate-500">Driver accounts / plan limit</p>
            </div>
          </Card>
          <Card className="flex items-center gap-3">
            <div className="rounded-xl bg-amber-50 p-2.5 text-amber-600">
              <AlertTriangle size={20} />
            </div>
            <div>
              <p className="text-xl font-bold text-slate-900">{changePending}</p>
              <p className="text-xs font-medium text-slate-500">Awaiting first password change</p>
            </div>
          </Card>
        </div>
      )}

      {createdSecret && (
        <TempPasswordBox
          email={createdSecret.email}
          password={createdSecret.password}
          onDismiss={() => setCreatedSecret(null)}
        />
      )}

      {error && (
        <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={fetchStaff}
            className="gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw size={14} /> Retry
          </Button>
        </div>
      )}

      <Card padded={false}>
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">Accounts</h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
            {staff.length}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-6 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Password</th>
                <th className="px-6 py-3">Last login</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-sm text-slate-400">
                    Loading accounts...
                  </td>
                </tr>
              ) : staff.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-sm text-slate-400">
                    No accounts yet.
                  </td>
                </tr>
              ) : (
                staff.map((member) => (
                  <tr key={member.id} className="hover:bg-slate-50/60">
                    <td className="px-6 py-3.5 font-semibold text-slate-800">{member.name}</td>
                    <td className="px-4 py-3.5 text-slate-600">{member.email}</td>
                    <td className="px-4 py-3.5 text-slate-600">{member.phone || "—"}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          ROLE_BADGES[member.role] || "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {ROLE_LABELS[member.role] || member.role}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      {member.must_change_password ? (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                          Temporary
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">Active</span>
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-slate-600">
                      {member.last_login_at ? (
                        formatDate(member.last_login_at, { withTime: true })
                      ) : (
                        <span className="text-slate-400">Never</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setFormOpen(false);
          }}
        >
          <form
            onSubmit={handleCreate}
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {form.role === "driver" ? "Create driver account" : "Create dispatcher account"}
                </h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  {form.role === "driver"
                    ? "Creates a login and a linked driver record."
                    : "Gives access to fleet operations for this agency."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close"
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-600">
                  {formError}
                </div>
              )}

              <div>
                <label className={labelCls}>Role</label>
                <select
                  value={form.role}
                  onChange={setField("role")}
                  className={inputCls}
                >
                  <option value="driver">Driver</option>
                  <option value="dispatcher">Dispatcher</option>
                </select>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Full name *</label>
                  <input value={form.name} onChange={setField("name")} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Email *</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={setField("email")}
                    autoComplete="off"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Phone {form.role === "driver" ? "*" : ""}</label>
                  <input value={form.phone} onChange={setField("phone")} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Temporary password</label>
                  <input
                    type="text"
                    value={form.password}
                    onChange={setField("password")}
                    placeholder="Leave blank to generate"
                    autoComplete="off"
                    className={inputCls}
                  />
                </div>
                {form.role === "driver" && (
                  <>
                    <div>
                      <label className={labelCls}>Driving licence expiry *</label>
                      <input
                        type="date"
                        value={form.license_expiry}
                        onChange={setField("license_expiry")}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Licence image URL</label>
                      <input
                        value={form.driving_license_image_url}
                        onChange={setField("driving_license_image_url")}
                        placeholder="Optional"
                        className={inputCls}
                      />
                    </div>
                  </>
                )}
              </div>
              <p className="text-xs text-slate-400">
                The account is forced to change its password on first sign-in. If you leave the
                password blank, a secure temporary password is generated and shown once.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-4">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setFormOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="gap-2">
                <UserPlus size={15} />
                {saving ? "Creating..." : "Create account"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
