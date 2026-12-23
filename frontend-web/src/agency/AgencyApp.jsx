import { useEffect, useState } from "react";
import "leaflet/dist/leaflet.css";
import { Building2 } from "lucide-react";
import { AuthProvider, useAuth } from "../context/AuthContext";
import Sidebar from "../components/Sidebar";
import LoginPage from "../pages/LoginPage";
import ForgotPasswordPage from "../pages/ForgotPasswordPage";
import ErrorBoundary from "../components/ErrorBoundary";
import ServerWakeOverlay from "../components/ServerWakeOverlay";
import AgencyDashboard from "./AgencyDashboard";
import ForcePasswordChange from "./ForcePasswordChange";
import LicenceActivation from "./LicenceActivation";
import LicenceBlocked from "./LicenceBlocked";
import StaffManagement from "./StaffManagement";
import AgencyProfile from "./AgencyProfile";
import DriverDashboard from "../pages/DriverDashboard";
import Lorries from "../pages/Lorries";
import Drivers from "../pages/Drivers";
import TripAssignment from "../pages/TripAssignment";
import ExpiryAlerts from "../pages/ExpiryAlerts";
import LiveTracking from "../pages/LiveTracking";
import LiveFleetMap from "../pages/LiveFleetMap";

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

function WithLayout({ hash, children }) {
  return (
    <div className="flex h-screen bg-slate-100">
      <Sidebar activeHash={hash} />
      <main className="flex-1 overflow-y-auto">{children}</main>
    </div>
  );
}

function AgencyContent() {
  const { user, agency, licenceError, mustChangePassword, hydrating, refreshSession, logout } =
    useAuth();
  const hash = useHash();

  // If the persisted session is still valid but the licence changed while the
  // app was open (or a request just returned a licence error), make sure the
  // agency state is fresh when the user lands on the blocked screen.
  useEffect(() => {
    if (user && agency && agency.status !== "active" && agency.status !== "pending_activation") {
      refreshSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isResetPasswordRoute(hash)) {
    return <ForgotPasswordPage initialToken={readResetToken()} />;
  }

  if (!user) {
    if (hash === "#forgot-password") return <ForgotPasswordPage />;
    return <LoginPage target="agency" />;
  }

  if (hydrating) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-sm text-slate-500">Loading your workspace...</p>
      </div>
    );
  }

  if (user.role === "admin") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-800 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-700 text-slate-200">
            <Building2 size={22} />
          </div>
          <h1 className="mt-4 text-lg font-semibold text-white">
            Agency account required
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Administrator accounts use the separate LogiX Admin console and cannot open
            agency workspaces.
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

  // 1. Temporary / reset password must be replaced before anything else.
  if (mustChangePassword) {
    return <ForcePasswordChange />;
  }

  // 2. Licence gate. An explicit licence error code from the API wins, then
  //    the agency status from the session.
  const errorCode = licenceError?.code;
  if (errorCode === "LICENCE_NOT_ACTIVATED" && agency?.status === "pending_activation") {
    return <LicenceActivation />;
  }
  if (errorCode === "LICENCE_SUSPENDED" || errorCode === "LICENCE_EXPIRED" || errorCode === "LICENCE_NOT_ACTIVATED") {
    return (
      <LicenceBlocked code={errorCode} message={licenceError?.message || ""} />
    );
  }

  if (!agency) {
    return (
      <LicenceBlocked
        code="LICENCE_NOT_ACTIVATED"
        message="No agency licence is linked to this account. Ask your administrator to link your account to an agency."
      />
    );
  }

  if (agency.status === "pending_activation" || agency.status === "pending") {
    return <LicenceActivation />;
  }
  if (agency.status === "suspended") {
    return <LicenceBlocked code="LICENCE_SUSPENDED" />;
  }
  if (agency.status === "expired") {
    return <LicenceBlocked code="LICENCE_EXPIRED" />;
  }
  if (
    agency.licence_expires_at &&
    new Date(agency.licence_expires_at).getTime() <= Date.now()
  ) {
    return <LicenceBlocked code="LICENCE_EXPIRED" />;
  }
  if (agency.status !== "active") {
    return <LicenceBlocked code="LICENCE_NOT_ACTIVATED" />;
  }

  // 3. Active agency: role-based pages.
  if (user.role === "driver") {
    const page =
      hash === "#profile" ? (
        <AgencyProfile />
      ) : (
        <DriverDashboard />
      );
    return (
      <WithLayout hash={hash === "#profile" ? "#profile" : "#dashboard"}>
        <ErrorBoundary>{page}</ErrorBoundary>
      </WithLayout>
    );
  }

  let page = <AgencyDashboard />;
  let activeHash = "#dashboard";
  switch (hash) {
    case "#fleet-map":
      page = <LiveFleetMap />;
      activeHash = hash;
      break;
    case "#tracking":
      page = <LiveTracking />;
      activeHash = hash;
      break;
    case "#lorries":
      page = <Lorries />;
      activeHash = hash;
      break;
    case "#drivers":
      page = <Drivers />;
      activeHash = hash;
      break;
    case "#trip-assignments":
      page = <TripAssignment />;
      activeHash = hash;
      break;
    case "#expiry-alerts":
      page = <ExpiryAlerts />;
      activeHash = hash;
      break;
    case "#staff":
      page = <StaffManagement />;
      activeHash = hash;
      break;
    case "#profile":
      page = <AgencyProfile />;
      activeHash = hash;
      break;
    default:
      page = <AgencyDashboard />;
      activeHash = "#dashboard";
  }

  return (
    <WithLayout hash={activeHash}>
      <ErrorBoundary>{page}</ErrorBoundary>
    </WithLayout>
  );
}

export default function AgencyApp() {
  return (
    <AuthProvider>
      <ServerWakeOverlay />
      <AgencyContent />
    </AuthProvider>
  );
}
