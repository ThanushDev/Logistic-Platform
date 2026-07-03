import { useState } from "react";
import {
  LayoutDashboard,
  Package,
  Truck,
  MapPin,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

const navItems = [
  { label: "Dashboard Overview", icon: LayoutDashboard, href: "#dashboard" },
  { label: "Cargo Orders", icon: Package, href: "#orders" },
  { label: "Fleet Management", icon: Truck, href: "#trucks" },
  { label: "Live Tracking", icon: MapPin, href: "#tracking" },
];

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      className={`h-screen bg-slate-900 text-white flex flex-col transition-all duration-300 ${
        collapsed ? "w-16" : "w-60"
      }`}
    >
      <div className="flex items-center justify-between px-4 h-14 border-b border-slate-700">
        {!collapsed && (
          <h1 className="text-lg font-bold tracking-tight">LogiX</h1>
        )}
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="text-slate-400 hover:text-white cursor-pointer"
        >
          {collapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
        </button>
      </div>

      <nav className="flex-1 flex flex-col gap-1 p-2">
        {navItems.map((item) => (
          <a
            key={item.label}
            href={item.href}
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <item.icon size={20} />
            {!collapsed && <span className="text-sm">{item.label}</span>}
          </a>
        ))}
      </nav>
    </aside>
  );
}
