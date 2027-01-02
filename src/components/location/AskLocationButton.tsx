// "Ask geolocation" next to the call buttons: opens AskLocationPanel.
// icon: tight icon rows (tables, BookingEdit header); full: drawers; compact: small labelled button.
import { forwardRef, useState } from "react";
import { MapPin, Send, type LucideIcon, type LucideProps } from "lucide-react";
import AskLocationPanel from "./AskLocationPanel";
import type { LinkTarget } from "../../api/locationLinks";

/** Pin with a small "send" badge. */
export const AskLocationIcon = forwardRef<SVGSVGElement, LucideProps>(({ className = "", ...rest }, ref) => (
  <span className={`relative inline-block shrink-0 ${className}`} aria-hidden>
    <MapPin ref={ref} {...rest} className="h-full w-full" />
    <span className="absolute -bottom-1 -right-1 flex h-[60%] w-[60%] items-center justify-center rounded-full bg-white ring-1 ring-current">
      <Send className="h-[75%] w-[75%]" strokeWidth={2.5} />
    </span>
  </span>
)) as unknown as LucideIcon;

type Props = {
  target: LinkTarget;
  variant?: "icon" | "full" | "compact";
  className?: string;
};

export default function AskLocationButton({ target, variant = "icon", className = "" }: Props) {
  const [open, setOpen] = useState(false);
  const title = "Ask geolocation: send the customer a link to check their address and set their location";
  const onClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen(true);
  };

  const btn =
    variant === "full" ? (
      <button
        type="button"
        onClick={onClick}
        title={title}
        className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-primary bg-white px-3 py-2.5 text-primary hover:bg-primary/5 ${className}`}
      >
        <AskLocationIcon className="h-[18px] w-[18px]" /> Ask geolocation
      </button>
    ) : variant === "compact" ? (
      <button
        type="button"
        onClick={onClick}
        title={title}
        className={`inline-flex h-9 min-w-0 max-w-full items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 text-sm text-gray-700 hover:bg-gray-50 ${className}`}
      >
        <AskLocationIcon className="h-4 w-4 text-primary" />
        <span className="truncate">Ask location</span>
      </button>
    ) : (
      <button type="button" onClick={onClick} title={title} aria-label="Ask geolocation" className={`rounded-md p-1 hover:bg-gray-100 ${className}`}>
        <AskLocationIcon className="h-5 w-5 text-gray-600 hover:text-primary" />
      </button>
    );

  return (
    <>
      {btn}
      {open && <AskLocationPanel target={target} onClose={() => setOpen(false)} />}
    </>
  );
}
