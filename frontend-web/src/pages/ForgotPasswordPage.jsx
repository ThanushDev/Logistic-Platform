import { useState, useEffect } from "react";
import { ArrowLeft, Mail, KeyRound } from "lucide-react";
import api from "../services/api";

export default function ForgotPasswordPage({ initialToken = "" }) {
  const [step, setStep] = useState(initialToken ? "reset" : "email"); // email | sent | reset | done
  const [email, setEmail] = useState("");
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialToken) {
      setToken(initialToken);
      setStep("reset");
      setError("");
    }
  }, [initialToken]);

  const goToLogin = (e) => {
    e.preventDefault();
    if ((window.location.pathname.replace(/\/+$/, "") || "/") === "/") {
      window.location.hash = "";
    } else {
      window.location.assign("/");
    }
  };

  const clearResetUrl = () => {
    // Remove the one-time token from the address bar after a successful reset.
    if ((window.location.pathname.replace(/\/+$/, "") || "/") === "/reset-password") {
      window.history.replaceState({}, "", "/#forgot-password");
    } else if (window.location.hash.startsWith("#reset-password")) {
      window.history.replaceState({}, "", "#forgot-password");
    }
  };

  const handleRequestReset = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Enter your email");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post("/auth/forgot-password", { email: trimmedEmail });
      setToken("");
      setMessage(
        data?.message ||
          "If an account with that email exists, a password reset link has been sent."
      );
      setStep("sent");
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.response?.data?.error ||
          "Unable to send reset link. Please try again."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setError("");
    if (!token.trim()) {
      setError("This reset link is missing its token. Please request a new link.");
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }
    if (newPassword.length > 72) {
      setError("Password must be 72 characters or fewer");
      return;
    }
    if (newPassword !== confirmPw) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    try {
      await api.post("/auth/reset-password", {
        token: token.trim(),
        newPassword,
      });
      clearResetUrl();
      setToken("");
      setNewPassword("");
      setConfirmPw("");
      setStep("done");
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.response?.data?.error ||
          "Reset failed. Please try again."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-extrabold text-white tracking-tight">LogiX</h1>
          <p className="text-slate-400 mt-1 text-sm">Password Reset</p>
        </div>

        <div className="bg-slate-800 rounded-2xl p-8 border border-slate-700" aria-busy={busy}>
          {step === "email" && (
            <form onSubmit={handleRequestReset} className="space-y-4">
              <h2 className="text-base font-semibold text-white text-center">Enter your email</h2>
              {error && <div role="alert" className="bg-red-900/40 border border-red-700 text-red-300 text-sm rounded-lg px-4 py-2.5">{error}</div>}
              <div className="relative">
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy}
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg pl-9 pr-4 py-2.5 text-white text-sm outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                  placeholder="your@email.com" />
              </div>
              <button type="submit" disabled={busy}
                className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium rounded-lg py-2.5 text-sm transition cursor-pointer">
                {busy ? "Sending..." : "Send Reset Link"}
              </button>
              <a href="#forgot-password" onClick={goToLogin} className="block text-center text-xs text-slate-400 hover:text-slate-300 flex items-center justify-center gap-1">
                <ArrowLeft size={14} /> Back to Login
              </a>
            </form>
          )}

          {step === "sent" && (
            <div className="text-center space-y-4">
              <div className="w-12 h-12 bg-green-600 rounded-full flex items-center justify-center mx-auto">
                <span className="text-white text-xl">&#10003;</span>
              </div>
              <h2 className="text-base font-semibold text-white">Check your email</h2>
              <p className="text-sm text-slate-400">{message}</p>
              <a href="#forgot-password" onClick={goToLogin}
                className="block w-full bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-lg py-2.5 text-sm transition text-center cursor-pointer">
                Back to Login
              </a>
            </div>
          )}

          {step === "reset" && (
            <form onSubmit={handleReset} className="space-y-4">
              <h2 className="text-base font-semibold text-white text-center">Set new password</h2>
              {error && <div role="alert" className="bg-red-900/40 border border-red-700 text-red-300 text-sm rounded-lg px-4 py-2.5">{error}</div>}
              <div>
                <label className="text-xs text-slate-400 mb-1 block">New Password</label>
                <div className="relative">
                  <input type={showPw ? "text" : "password"} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} disabled={busy}
                    className="w-full bg-slate-700 border border-slate-600 rounded-lg px-4 py-2.5 pr-10 text-white text-sm outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                    placeholder="••••••••" />
                  <button type="button" onClick={() => setShowPw(!showPw)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer">
                    {showPw ? <KeyRound size={16} /> : <KeyRound size={16} />}
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Confirm Password</label>
                <input type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} disabled={busy}
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-4 py-2.5 text-white text-sm outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                  placeholder="••••••••" />
              </div>
              <button type="submit" disabled={busy}
                className="w-full bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white font-medium rounded-lg py-2.5 text-sm transition cursor-pointer">
                {busy ? "Resetting..." : "Reset Password"}
              </button>
            </form>
          )}

          {step === "done" && (
            <div className="text-center space-y-4">
              <div className="w-12 h-12 bg-green-600 rounded-full flex items-center justify-center mx-auto">
                <span className="text-white text-xl">&#10003;</span>
              </div>
              <h2 className="text-base font-semibold text-white">Password Reset Successful</h2>
              <p className="text-sm text-slate-400">You can now log in with your new password.</p>
              <a href="#forgot-password" onClick={goToLogin}
                className="block w-full bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-lg py-2.5 text-sm transition text-center cursor-pointer">
                Go to Login
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
