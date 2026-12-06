import React from "react";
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
}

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
