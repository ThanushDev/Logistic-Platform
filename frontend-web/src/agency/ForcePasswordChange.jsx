import { useState } from "react";
import { KeyRound, LogOut } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { getApiErrorMessage } from "../services/api";

const inputCls =
  "w-full rounded-lg border border-slate-600 bg-slate-700 px-4 py-2.5 text-sm text-white placeholder-slate-400 outline-none focus:border-transparent focus:ring-2 focus:ring-blue-500 disabled:opacity-60";

// Shown on first login (temp password) or after an admin resets the owner's
// password. The backend rejects every agency route with
// PASSWORD_CHANGE_REQUIRED until this succeeds.
export default function ForcePasswordChange() {
  const { user, changePassword, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!currentPassword) {
      setError("Enter your temporary password");
      return;
    }
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters");
      return;
    }
    if (newPassword.length > 72) {
      setError("New password must be 72 characters or fewer");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match");
      return;
    }
    if (newPassword === currentPassword) {
      setError("New password must be different from the temporary password");
      return;
    }
    setBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to update password"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-white">LogiX Agency</h1>
          <p className="mt-1 text-sm text-slate-400">Secure your account</p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-slate-700 bg-slate-800 p-8"
        >
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-500/15 text-blue-300">
              <KeyRound size={22} />
            </div>
            <h2 className="mt-3 text-lg font-semibold text-white">Set a new password</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              {user?.name ? `Hi ${user.name}, your` : "Your"} account was created with a
              temporary password. Choose a new password to continue.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-700 bg-red-900/40 px-4 py-2.5 text-sm text-red-300"
            >
              {error}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-300">
              Temporary password
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              className={inputCls}
              placeholder="Enter the password you just used"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-300">
              New password
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              className={inputCls}
              placeholder="At least 8 characters"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-300">
              Confirm new password
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              className={inputCls}
              placeholder="Repeat new password"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full cursor-pointer rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? "Updating..." : "Change password & continue"}
          </button>

          <button
            type="button"
            onClick={logout}
            className="mx-auto flex cursor-pointer items-center gap-1.5 text-xs text-slate-400 transition hover:text-slate-200"
          >
            <LogOut size={13} /> Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
