import { useState } from "react";
import {
  Banknote,
  CreditCard,
  Download,
  IndianRupee,
  Link as LinkIcon,
  Loader2,
  RefreshCw,
  Smartphone,
  type LucideIcon,
} from "lucide-react";

/** One entry from GET /payments/?booking=<id> (BookingPaymentSerializer). */
export type BookingPaymentEntry = {
  id?: string;
  amount?: string | number | null;
  status?: string | null;
  method?: string | null;
  remarks?: string | null;
  payment_link?: string | null;
  gateway_payment_id?: string | null;
  file_url?: string | null;
  created_at?: string | null;
};

const METHOD: Record<string, { label: string; icon: LucideIcon }> = {
  cash: { label: "Cash", icon: Banknote },
  upi: { label: "UPI", icon: Smartphone },
  online: { label: "Online", icon: CreditCard },
};

// status → [badge classes, icon circle classes]
const STATUS: Record<string, { label: string; badge: string; tone: string }> = {
  success: { label: "Paid", badge: "bg-green-100 text-green-700", tone: "bg-green-100 text-green-700" },
  failed: { label: "Failed", badge: "bg-red-100 text-red-700", tone: "bg-red-100 text-red-700" },
  initiated: { label: "Link sent", badge: "bg-amber-100 text-amber-700", tone: "bg-amber-100 text-amber-700" },
  pending: { label: "Pending", badge: "bg-gray-100 text-gray-700", tone: "bg-gray-100 text-gray-600" },
  refunded: { label: "Refunded", badge: "bg-violet-100 text-violet-700", tone: "bg-violet-100 text-violet-700" },
};

const inr = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : "₹—";
};

const when = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

export default function BookingPaymentItem({
  payment,
  onRefresh,
}: {
  payment: BookingPaymentEntry;
  /** Re-checks the booking's latest Razorpay payment, then reloads the list. */
  onRefresh?: () => Promise<void> | void;
}) {
  const [refreshing, setRefreshing] = useState(false);
  const status = STATUS[(payment.status || "").toLowerCase()] || {
    label: (payment.status || "unknown").replace(/_/g, " "),
    badge: "bg-gray-100 text-gray-700",
    tone: "bg-gray-100 text-gray-600",
  };
  const method = METHOD[(payment.method || "").toLowerCase()];
  const Icon = method?.icon || IndianRupee;
  const isOnline = (payment.method || "").toLowerCase() === "online";

  return (
    <div className="flex gap-3">
      <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${status.tone}`}>
        <Icon className="h-4 w-4" aria-hidden />
      </div>

      <div className="min-w-0 flex-1">
        {/* Amount + status + refresh */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold tabular-nums text-gray-900">{inr(payment.amount)}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${status.badge}`}>
              {status.label}
            </span>
          </div>
          {onRefresh && isOnline && (
            <button
              type="button"
              title="Refresh payment status from Razorpay"
              aria-label="Refresh payment status"
              disabled={refreshing}
              className="shrink-0 rounded-md p-1.5 text-blue-600 hover:bg-blue-50 disabled:opacity-50"
              onClick={async (e) => {
                e.stopPropagation();
                setRefreshing(true);
                try {
                  await onRefresh();
                } finally {
                  setRefreshing(false);
                }
              }}
            >
              {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            </button>
          )}
        </div>

        {/* Method · time · gateway id */}
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-gray-500">
          <span className="font-medium text-gray-700">{method?.label || payment.method || "—"}</span>
          {when(payment.created_at) && <span>· {when(payment.created_at)}</span>}
        </div>
        {payment.gateway_payment_id && (
          <div className="mt-0.5 truncate text-[11px] text-gray-400" title={payment.gateway_payment_id}>
            {payment.gateway_payment_id}
          </div>
        )}

        {payment.remarks && (
          <div className="mt-2 rounded-md bg-gray-50 px-2.5 py-1.5 text-xs text-gray-600 break-words">{payment.remarks}</div>
        )}

        {(payment.payment_link || payment.file_url) && (
          <div className="mt-2 flex flex-wrap gap-2">
            {payment.payment_link && (
              <a
                href={payment.payment_link}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                <LinkIcon className="h-3.5 w-3.5 text-indigo-600" />
                Payment link
              </a>
            )}
            {payment.file_url && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  window.open(payment.file_url as string, "_blank");
                }}
                className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                <Download className="h-3.5 w-3.5 text-emerald-600" />
                Receipt
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
