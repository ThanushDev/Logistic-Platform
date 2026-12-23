import { useState } from "react";
import {
  LayoutDashboard,
  Truck,
  MapPin,
  ChevronLeft,
  ChevronRight,
  LogOut,
  UserPlus,
  Radar,
  Users,
  Clock,
  AlertTriangle,
  User,
  Server,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { isDesktop } from "../services/config";
import ServerSettingsModal from "./ServerSettingsModal";

const ROLE_LABELS = {
  agency_owner: "Agency owner",
  dispatcher: "Dispatcher",
  driver: "Driver",
};

const fleetGroups = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", icon: LayoutDashboard, href: "#dashboard" },
      { label: "Live Fleet Map", icon: Radar, href: "#fleet-map" },
      { label: "Live Tracking", icon: MapPin, href: "#tracking" },
    ],
  },
  {
    label: "Fleet Operations",
    items: [
      { label: "Lorries", icon: Truck, href: "#lorries" },
      { label: "Drivers", icon: Users, href: "#drivers" },
      { label: "Trip Assignments", icon: Clock, href: "#trip-assignments" },
      { label: "Expiry Alerts", icon: AlertTriangle, href: "#expiry-alerts" },
    ],
  },
  {
    label: "Account",
    items: [
      { label: "Team & Accounts", icon: UserPlus, href: "#staff" },
      { label: "Profile & Licence", icon: User, href: "#profile" },
    ],
  },
];

const navGroupsByRole = {
  agency_owner: fleetGroups,
  dispatcher: fleetGroups,
  driver: [
    {
      label: "Overview",
      items: [
        { label: "My Trips", icon: LayoutDashboard, href: "#dashboard" },
        { label: "Profile & Licence", icon: User, href: "#profile" },
      ],
    },
  ],
};

export default function Sidebar({ activeHash = "#dashboard" }) {
  const [collapsed, setCollapsed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { user, agency, logout } = useAuth();
  const role = user?.role || "dispatcher";
  const groups = navGroupsByRole[role] || navGroupsByRole.dispatcher;
  const roleLabel = ROLE_LABELS[role] || role;

  return (
    <aside
      className={`flex h-screen shrink-0 flex-col bg-slate-900 text-white transition-all duration-300 ${
        collapsed ? "w-16" : "w-64"
      }`}
    >
      <div className="flex h-14 items-center justify-between border-b border-slate-700 px-4">
        {!collapsed && (
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold tracking-tight">LogiX</h1>
            <span className="rounded-full bg-blue-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-blue-300">
              Agency
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="cursor-pointer text-slate-400 transition-colors hover:text-white"
        >
          {collapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
        </button>
      </div>

      {!collapsed && user && (
        <div className="border-b border-slate-800 px-4 py-3">
          <p className="truncate text-sm font-medium text-white">{user.name}</p>
          <p className="truncate text-xs text-slate-400">{roleLabel}</p>
          {agency?.name && (
            <p className="mt-1 truncate text-xs font-medium text-blue-300">
              {agency.name}
            </p>
          )}
        </div>
      )}

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-2">
        {groups.map((group) => (
          <div key={group.label} className="contents">
            {!collapsed && (
              <p className="mt-3 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500 first:mt-1">
                {group.label}
              </p>
            )}
            {group.items.map((item) => {
              const active = activeHash === item.href;
              return (
                <a
                  key={item.label}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors ${
                    active
                      ? "bg-slate-800 text-white"
                      : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  <item.icon size={20} />
                  {!collapsed && <span className="text-sm">{item.label}</span>}
                </a>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="space-y-1 border-t border-slate-800 p-2">
        {isDesktop() && (
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <Server size={20} />
            {!collapsed && <span className="text-sm">Server settings</span>}
          </button>
        )}
        <button
          type="button"
          onClick={logout}
          className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-red-400"
        >
          <LogOut size={20} />
          {!collapsed && <span className="text-sm">Logout</span>}
        </button>
      </div>

      {settingsOpen && (
        <ServerSettingsModal onClose={() => setSettingsOpen(false)} />
      )}
    </aside>
  );
}
