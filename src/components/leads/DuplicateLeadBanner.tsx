import { AlertTriangle } from "lucide-react";
import { statusLabel, type DuplicateExisting } from "../../utils/leads";

/**
 * Amber banner for an existing open lead with the same mobile (check-mobile
 * result or a 409 duplicate). "Open lead" only when the viewer can see it.
 */
export default function DuplicateLeadBanner({
  existing,
  title = "An open lead already exists for this mobile.",
  onOpen,
}: {
  existing: DuplicateExisting;
  title?: string;
  onOpen?: (id: number) => void;
}) {
  const owner = existing.assigned_to?.name;
  return (
    <div className="flex flex-col gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
        <div className="min-w-0">
          <div className="font-medium">{title}</div>
          <div className="mt-0.5 break-words text-xs text-amber-800">
            Open lead {existing.ref_id || ""} · {existing.name} · {statusLabel(existing.status)}
            {owner ? ` · owner ${owner}` : ""}
            {!existing.can_view && owner ? ` — talk to ${owner}.` : ""}
          </div>
        </div>
      </div>
      {existing.can_view && existing.id != null && onOpen && (
        <button
          type="button"
          onClick={() => onOpen(existing.id as number)}
          className="h-9 shrink-0 self-start rounded-md border border-amber-300 bg-white px-3 text-xs font-medium text-amber-800 hover:bg-amber-100 sm:self-auto"
        >
          Open lead
        </button>
      )}
    </div>
  );
}
