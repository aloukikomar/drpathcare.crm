// "Call via TL" next to an existing Call button. Hidden unless the server says
// via_tl.available for this user. Rings the Team Lead first, then the customer.
import { forwardRef, useState } from "react";
import { toast } from "react-toastify";
import { PhoneOutgoing, Users, type LucideIcon, type LucideProps } from "lucide-react";
import { callErrorText, connectCall, useCallViaTl, viaTlSuccessText, type CallPayload } from "../../api/calls";

/** Phone with a small "people" badge: distinct from the plain Call icon. */
export const PhoneViaTlIcon = forwardRef<SVGSVGElement, LucideProps>(({ className = "", ...rest }, ref) => (
  <span className={`relative inline-block shrink-0 ${className}`} aria-hidden>
    <PhoneOutgoing ref={ref} {...rest} className="h-full w-full" />
    <span className="absolute -bottom-1 -right-1 flex h-[60%] w-[60%] items-center justify-center rounded-full bg-white ring-1 ring-current">
      <Users className="h-[80%] w-[80%]" strokeWidth={2.5} />
    </span>
  </span>
)) as unknown as LucideIcon;

type Props = {
  payload: CallPayload;
  /** icon: tight icon rows (title carries the TL name); full: drawers ("Call via TL · Neha Sharma") */
  variant?: "icon" | "full" | "compact";
  className?: string;
  onCalled?: () => void;
};

export default function CallViaTlButton({ payload, variant = "icon", className = "", onCalled }: Props) {
  const via = useCallViaTl();
  const [busy, setBusy] = useState(false);
  if (!via) return null;

  const title = `Call via TL${via.name ? ` · ${via.name}` : ""}: rings your Team Lead first, then the customer`;
  const call = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      const res: any = await connectCall(payload, "tl");
      toast.success(viaTlSuccessText((res?.data ?? res)?.via_name || via.name));
      onCalled?.();
    } catch (err: any) {
      toast.error(callErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (variant === "full") {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={call}
        title={title}
        className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-blue-600 bg-white px-3 py-2.5 text-blue-700 hover:bg-blue-50 disabled:opacity-50 ${className}`}
      >
        {busy ? (
          "Connecting…"
        ) : (
          <>
            <PhoneViaTlIcon className="h-[18px] w-[18px]" />
            <span className="min-w-0 truncate">Call via TL{via.name ? ` · ${via.name}` : ""}</span>
          </>
        )}
      </button>
    );
  }
  if (variant === "compact") {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={call}
        title={title}
        className={`inline-flex h-9 min-w-0 max-w-full items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 text-sm text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      >
        <PhoneViaTlIcon className="h-4 w-4 text-green-600" />
        <span className="truncate">{busy ? "Connecting…" : "Via TL"}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      disabled={busy}
      onClick={call}
      title={title}
      aria-label={title}
      className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md p-1 hover:bg-gray-100 disabled:cursor-wait disabled:opacity-50 sm:min-h-0 sm:min-w-0 ${className}`}
    >
      <PhoneViaTlIcon className={`h-5 w-5 ${busy ? "animate-pulse text-primary" : "text-gray-600 hover:text-primary"}`} />
    </button>
  );
}
