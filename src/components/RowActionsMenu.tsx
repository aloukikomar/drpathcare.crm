import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal, type LucideIcon } from "lucide-react";

export type RowAction = {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Tailwind text colour for the icon when enabled, e.g. "text-blue-600" */
  color: string;
  disabled?: boolean;
  /** Shown instead of the label's tooltip when disabled, e.g. "No payments yet" */
  disabledHint?: string;
  onClick: () => void;
};

/**
 * Compact "⋯" button that opens a menu of row actions. Used on small screens
 * instead of a row of icons. The menu renders in a portal (not clipped by the
 * scrolling table) and closes on outside tap, scroll, resize or Escape.
 */
export default function RowActionsMenu({ actions, className = "" }: { actions: RowAction[]; className?: string }) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number; above: boolean } | null>(null);

  const close = () => setPos(null);

  useEffect(() => {
    if (!pos) return;
    const onDown = (e: Event) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos]);

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (pos) return close();
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const menuHeight = actions.length * 44 + 12;
    const above = r.bottom + menuHeight + 8 > window.innerHeight;
    setPos({ top: above ? r.top - 4 : r.bottom + 4, right: Math.max(8, window.innerWidth - r.right), above });
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label="Row actions"
        aria-haspopup="menu"
        aria-expanded={!!pos}
        onClick={toggle}
        className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 active:bg-gray-200 ${pos ? "bg-gray-100" : ""} ${className}`}
      >
        <MoreHorizontal className="h-5 w-5" />
      </button>

      {pos &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            className="fixed z-[100] min-w-[11rem] overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-xl"
            style={{ top: pos.top, right: pos.right, transform: pos.above ? "translateY(-100%)" : undefined }}
            onClick={(e) => e.stopPropagation()}
          >
            {actions.map((a) => {
              const Icon = a.icon;
              return (
                <button
                  key={a.key}
                  type="button"
                  role="menuitem"
                  disabled={a.disabled}
                  title={a.disabled ? a.disabledHint : undefined}
                  onClick={() => {
                    if (a.disabled) return;
                    close();
                    a.onClick();
                  }}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm text-gray-800 hover:bg-gray-50 active:bg-gray-100 disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:bg-transparent"
                >
                  <Icon className={`h-4 w-4 shrink-0 ${a.disabled ? "text-gray-300" : a.color}`} />
                  <span className="flex-1">{a.label}</span>
                  {a.disabled && a.disabledHint && <span className="text-[11px] text-gray-400">{a.disabledHint}</span>}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
