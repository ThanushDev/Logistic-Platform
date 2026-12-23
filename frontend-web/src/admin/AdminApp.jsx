import { useEffect, useState } from "react";
import {
  Building2,
  LayoutDashboard,
  LogOut,
  User,
} from "lucide-react";
import { AuthProvider, useAuth } from "../context/AuthContext";
import LoginPage from "../pages/LoginPage";
import ForgotPasswordPage from "../pages/ForgotPasswordPage";
import ErrorBoundary from "../components/ErrorBoundary";
import ServerWakeOverlay from "../components/ServerWakeOverlay";
import AdminDashboard from "./AdminDashboard";
import AdminProfile from "./AdminProfile";

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash || "#dashboard");
  useEffect(() => {
    const onHash = () => setHash(window.location.hash || "#dashboard");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return hash;
}

function isResetPasswordRoute(hash) {
  if (hash.startsWith("#reset-password")) return true;
  return (window.location.pathname.replace(/\/+$/, "") || "/") === "/reset-password";
}

function readResetToken() {
  if (typeof window === "undefined") return "";
  if ((window.location.pathname.replace(/\/+$/, "") || "/") === "/reset-password") {
    return new URLSearchParams(window.location.search).get("token") || "";
  }
  if (window.location.hash.startsWith("#reset-password")) {
    const query = window.location.hash.split("?")[1] || "";
    return new URLSearchParams(query).get("token") || "";
  }
  return "";
}

const NAV = [
  { label: "Dashboard Overview", icon: LayoutDashboard, href: "#dashboard" },
  { label: "Profile", icon: User, href: "#profile" },
];

function AdminLayout({ hash, children }) {
  const { user, logout } = useAuth();
  return (
    <div className="flex h-screen bg-slate-100">
      <aside className="flex h-screen w-60 shrink-0 flex-col bg-slate-900 text-white">
        <div className="flex h-14 items-center gap-2 border-b border-slate-700 px-4">
          <h1 className="text-lg font-bold tracking-tight">LogiX</h1>
          <span className="rounded-full bg-slate-700 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-200">
            Admin
          </span>
        </div>
        <div className="border-b border-slate-800 px-4 py-3">
          <p className="truncate text-sm font-medium text-white">{user?.name}</p>
          <p className="text-xs text-slate-400">Administrator</p>
        </div>
        <nav className="flex flex-1 flex-col gap-1 p-2">
          {NAV.map((item) => {
            const active = hash === item.href;
            return (
              <a
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                  active
                    ? "bg-slate-800 text-white"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <item.icon size={20} />
                {item.label}
              </a>
            );
          })}
        </nav>
        <div className="border-t border-slate-800 p-2">
          <button
            type="button"
            onClick={logout}
            className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-red-400"
          >
            <LogOut size={20} />
            <span className="text-sm">Logout</span>
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto">{children}</main>
    </div>
  );
}

function AdminContent() {
  const { user, hydrating, logout } = useAuth();
  const hash = useHash();

  if (isResetPasswordRoute(hash)) {
    return <ForgotPasswordPage initialToken={readResetToken()} />;
  }

  if (!user) {
    if (hash === "#forgot-password") return <ForgotPasswordPage />;
    return <LoginPage target="admin" />;
  }

  if (hydrating) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-sm text-slate-500">Loading admin console...</p>
      </div>
    );
  }

  if (user.role !== "admin") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-800 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-700 text-slate-200">
            <Building2 size={22} />
          </div>
          <h1 className="mt-4 text-lg font-semibold text-white">
            Administrator access required
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            This console is for platform administrators. Agency accounts should
            sign in through the LogiX Agency app.
          </p>
          <button
            type="button"
            onClick={logout}
            className="mt-5 w-full cursor-pointer rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const page =
    hash === "#profile" ? (
      <AdminProfile />
    ) : (
      <AdminDashboard />
    );

  return (
    <AdminLayout hash={hash === "#profile" ? "#profile" : "#dashboard"}>
      <ErrorBoundary>{page}</ErrorBoundary>
    </AdminLayout>
  );
}

export default function AdminApp() {
  return (
    <AuthProvider>
      <ServerWakeOverlay />
      <AdminContent />
    </AuthProvider>
  );
}
