import { useState } from "react";
import { Server, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { isDesktop } from "../services/config";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import ChangePasswordForm from "../components/ChangePasswordForm";
import ServerSettingsModal from "../components/ServerSettingsModal";
import { formatDate } from "../utils/status";

function initialsOf(name) {
  return (name || "?")
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export default function AdminProfile() {
  const { user } = useAuth();
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6 lg:p-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
          Account
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          Administrator Profile
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Your platform administrator account and password.
        </p>
      </header>

      <Card className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-slate-600 to-slate-900 text-lg font-semibold text-white">
          {initialsOf(user?.name)}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold text-slate-900">{user?.name}</h2>
          <p className="truncate text-sm text-slate-500">{user?.email}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
              <ShieldCheck size={13} /> Administrator
            </span>
            <span className="text-xs text-slate-400">
              Last login: {formatDate(user?.last_login_at, { withTime: true })}
            </span>
          </div>
        </div>
        {isDesktop() && (
          <Button
            variant="secondary"
            onClick={() => setSettingsOpen(true)}
            className="gap-2 self-start sm:self-auto"
          >
            <Server size={15} /> Server settings
          </Button>
        )}
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-slate-900">Change password</h2>
        <p className="mb-5 mt-1 text-sm text-slate-500">
          Use at least 8 characters. You will stay signed in after changing it.
        </p>
        <ChangePasswordForm />
      </Card>

      {settingsOpen && (
        <ServerSettingsModal onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  );
}
