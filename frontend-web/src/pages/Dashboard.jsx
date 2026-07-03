import { Route, Package, Truck, Clock } from "lucide-react";

const metrics = [
  { label: "Total Trips", value: "128", icon: Route, color: "text-blue-500" },
  { label: "Active Trucks", value: "24", icon: Truck, color: "text-green-500" },
  { label: "Pending Cargo", value: "47", icon: Package, color: "text-amber-500" },
  { label: "In Transit", value: "19", icon: Clock, color: "text-purple-500" },
];

export default function Dashboard() {
  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold text-slate-800">Dashboard Overview</h1>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {metrics.map((m) => (
          <div
            key={m.label}
            className="bg-white rounded-xl border border-slate-200 p-5 flex items-center gap-4 shadow-sm"
          >
            <div className={`p-3 rounded-lg bg-slate-100 ${m.color}`}>
              <m.icon size={24} />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">{m.value}</p>
              <p className="text-sm text-slate-500">{m.label}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="font-semibold text-slate-700 mb-2">Recent Activity</h2>
          <p className="text-sm text-slate-400">No recent activity to display.</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="font-semibold text-slate-700 mb-2">Fleet Status</h2>
          <p className="text-sm text-slate-400">All systems operational.</p>
        </div>
      </div>
    </div>
  );
}
