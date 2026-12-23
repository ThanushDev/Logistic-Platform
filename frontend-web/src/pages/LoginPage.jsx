import { useState } from "react";
import { Eye, EyeOff, Server } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { getApiErrorMessage } from "../services/api";
import { isDesktop } from "../services/config";
import ServerSettingsModal from "../components/ServerSettingsModal";

const BRANDING = {
  admin: {
    title: "LogiX Admin",
    subtitle: "Licence & agency console",
    heading: "Administrator sign in",
    emailPlaceholder: "admin@logix.com",
    footnote: "Authorised platform administrators only.",
  },
  agency: {
    title: "LogiX Agency",
    subtitle: "Smart transport workspace",
    heading: "Sign in to your workspace",
    emailPlaceholder: "you@agency.com",
    footnote: "For agency owners, dispatchers and drivers.",
  },
};

export default function LoginPage({ target }) {
  const resolvedTarget =
    target ||
    (import.meta.env.VITE_APP_TARGET === "admin" ? "admin" : "agency");
  const branding = BRANDING[resolvedTarget] || BRANDING.agency;
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password.trim()) {
      setError("Email and password are required");
      return;
    }
    setBusy(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(getApiErrorMessage(err, "Login failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-10 text-center">
          <h1 className="text-4xl font-extrabold tracking-tight text-white">
            {branding.title}
          </h1>
          <p className="mt-2 text-sm text-slate-400">{branding.subtitle}</p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-slate-700 bg-slate-800 p-8"
        >
          <h2 className="text-center text-lg font-semibold text-white">
            {branding.heading}
          </h2>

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
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              className="w-full rounded-lg border border-slate-600 bg-slate-700 px-4 py-2.5 text-sm text-white placeholder-slate-400 outline-none focus:border-transparent focus:ring-2 focus:ring-blue-500"
              placeholder={branding.emailPlaceholder}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-300">
              Password
            </label>
            <div className="relative">
              <input
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full rounded-lg border border-slate-600 bg-slate-700 px-4 py-2.5 pr-10 text-sm text-white placeholder-slate-400 outline-none focus:border-transparent focus:ring-2 focus:ring-blue-500"
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                aria-label={showPw ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-200"
              >
                {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <a
              href="#forgot-password"
              className="text-xs text-blue-400 transition hover:text-blue-300"
            >
              Forgot Password?
            </a>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full cursor-pointer rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? "Signing in..." : "Sign In"}
          </button>

          <p className="text-center text-xs text-slate-500">{branding.footnote}</p>

          {isDesktop() && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="mx-auto flex cursor-pointer items-center gap-1.5 text-xs text-slate-400 transition hover:text-slate-200"
            >
              <Server size={13} /> Server settings
            </button>
          )}
        </form>
      </div>

      {settingsOpen && (
        <ServerSettingsModal onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  );
}
