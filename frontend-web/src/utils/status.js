export const AGENCY_STATUSES = [
  "pending_activation",
  "active",
  "suspended",
  "expired",
];

export const STATUS_META = {
  pending_activation: {
    label: "Pending activation",
    shortLabel: "Pending",
    badge: "bg-amber-100 text-amber-700",
    dot: "bg-amber-500",
  },
  active: {
    label: "Active",
    shortLabel: "Active",
    badge: "bg-emerald-100 text-emerald-700",
    dot: "bg-emerald-500",
  },
  suspended: {
    label: "Suspended",
    shortLabel: "Suspended",
    badge: "bg-red-100 text-red-700",
    dot: "bg-red-500",
  },
  expired: {
    label: "Expired",
    shortLabel: "Expired",
    badge: "bg-slate-200 text-slate-600",
    dot: "bg-slate-500",
  },
};

export const PLAN_DAYS = {
  starter: 30,
  growth: 90,
  enterprise: 365,
  legacy: 365,
};

export const PLAN_LABELS = {
  starter: "Starter",
  growth: "Growth",
  enterprise: "Enterprise",
  legacy: "Legacy",
};

export function planLabel(plan) {
  return PLAN_LABELS[plan] || plan || "—";
}

export function statusMeta(status) {
  return (
    STATUS_META[status] || {
      label: status || "Unknown",
      shortLabel: status || "Unknown",
      badge: "bg-slate-100 text-slate-600",
      dot: "bg-slate-400",
    }
  );
}

export function formatDate(value, { withTime = false } = {}) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function formatDateInput(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
