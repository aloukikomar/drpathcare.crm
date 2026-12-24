import React, { useState } from "react";
import { Info } from "lucide-react";
import StaffSelect, { type StaffSelectOption } from "./StaffSelect";
import type { Scope, StaffOptionsState } from "../hooks/useStaffFilter";

interface StaffFilterControlsProps {
  staffOpts: StaffOptionsState | null;
  staffId: number | null;
  scope: Scope;
  showStaffFilter: boolean;
  showScopeToggle: boolean;
  onStaffChange: (o: StaffSelectOption) => void;
  onScopeChange: (s: Scope) => void;
  selectClassName?: string;
  /** Opt-in: 36px-tall controls for compact toolbars (default keeps the original size). */
  compact?: boolean;
  /** Opt-in: hover titles on Self/Team explaining the booking rules (Dashboard, Bookings). */
  explainScope?: boolean;
}

const SELF_TITLE = "Bookings with this person that aren't assigned to anyone under them";
const TEAM_TITLE = "Bookings with this person or anyone under them";

/**
 * Explains "Self" for a person with staff under them.
 * sm and up: the sentence, styled by `textClassName` (parent decides wrap/truncate).
 * Phones: only an info icon in the same row (no extra height); tapping it
 * shows the sentence on its own line (`basis-full`, so the parent should be a
 * wrapping flex row).
 */
export const SelfScopeHint: React.FC<{ name: string; textClassName?: string }> = ({
  name,
  textClassName = "basis-full",
}) => {
  const [open, setOpen] = useState(false);
  const text = `Self = bookings with ${name} that aren't assigned to anyone under them.`;
  return (
    <>
      <span title={text} className={`hidden sm:block text-xs text-gray-500 ${textClassName}`}>
        {text}
      </span>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={text}
        aria-label="What does Self mean?"
        aria-expanded={open}
        className={`sm:hidden shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-full ${
          open ? "text-[#635bff]" : "text-gray-400 hover:text-gray-600"
        }`}
      >
        <Info className="w-4 h-4" />
      </button>
      {open && <span className="sm:hidden basis-full text-xs text-gray-500">{text}</span>}
    </>
  );
};

/**
 * Staff picker + Self/Team toggle (fragment, so the parent controls layout).
 * Renders nothing when the viewer can't filter or options failed to load.
 */
const StaffFilterControls: React.FC<StaffFilterControlsProps> = ({
  staffOpts,
  staffId,
  scope,
  showStaffFilter,
  showScopeToggle,
  onStaffChange,
  onScopeChange,
  selectClassName = "w-full sm:w-60",
  compact = false,
  explainScope = false,
}) => (
  <>
    {/* STAFF FILTER */}
    {showStaffFilter && staffOpts && (
      <StaffSelect
        options={staffOpts.options}
        value={staffId}
        onChange={onStaffChange}
        className={selectClassName}
        compact={compact}
      />
    )}

    {/* SCOPE TOGGLE */}
    {showScopeToggle && (
      <div
        className={`inline-flex rounded-md border bg-white p-0.5 text-sm ${
          compact ? "h-9 shrink-0" : "self-start sm:self-auto"
        }`}
      >
        {(["self", "team"] as Scope[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onScopeChange(s)}
            title={explainScope ? (s === "self" ? SELF_TITLE : TEAM_TITLE) : undefined}
            className={`px-3 ${compact ? "" : "py-1.5 "}rounded ${
              scope === s
                ? "bg-[#635bff] text-white"
                : "text-gray-600 hover:bg-gray-50"
            }`}
          >
            {s === "self" ? "Self" : "Team"}
          </button>
        ))}
      </div>
    )}
  </>
);

export default StaffFilterControls;
