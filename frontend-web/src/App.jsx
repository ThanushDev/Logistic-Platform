import { useState, useEffect } from "react";
import Sidebar from "./components/Sidebar";
import Dashboard from "./pages/Dashboard";
import LiveTracking from "./pages/LiveTracking";

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash || "#dashboard");
  useEffect(() => {
    const onHash = () => setHash(window.location.hash || "#dashboard");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return hash;
}

export default function App() {
  const hash = useHash();

  const page = hash === "#tracking" ? <LiveTracking /> : <Dashboard />;

  return (
    <div className="flex h-screen bg-slate-100">
      <Sidebar />
      <main className="flex-1 overflow-y-auto">{page}</main>
    </div>
  );
}
