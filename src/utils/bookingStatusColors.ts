// Booking status colours, shared by the dashboard's Booking Status pie and the
// bookings chart so a status has the same colour everywhere.
export const STATUS_COLORS: Record<string, string> = {
  open: "#3b82f6", // blue-500 — new / untouched
  verified: "#facc15", // yellow-400
  root_manager: "#6366f1", // indigo-500
  phlebo: "#f59e0b", // amber-500 — phlebo assigned
  sample_collected: "#06b6d4", // cyan-500
  payment_collected: "#10b981", // emerald-500
  report_uploaded: "#8b5cf6", // violet-500
  health_manager: "#14b8a6", // teal-500
  dietitian: "#ec4899", // pink-500
  completed: "#22c55e", // green-500 — final success
  failed: "#ef4444", // red-500
  cancelled: "#ef4444",
};

export const STATUS_FALLBACK_COLOR = "#9ca3af"; // gray-400 (e.g. rescheduled)

export const statusColor = (s: string) => STATUS_COLORS[s] || STATUS_FALLBACK_COLOR;

/** "payment_collected" -> "Payment collected" */
export const statusLabel = (s: string) => {
  const t = String(s ?? "").replaceAll("_", " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : "Unknown";
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  initiated: "Link sent",
  success: "Paid",
  failed: "Failed",
  refunded: "Refunded",
  not_required: "Not required",
};

/** Booking payment_status -> display label, e.g. "success" -> "Paid". */
export const paymentStatusLabel = (s: string) => PAYMENT_STATUS_LABELS[s] || statusLabel(s);
