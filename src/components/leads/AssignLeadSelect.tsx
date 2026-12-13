import { useEffect, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { customerApi } from "../../api/axios";
import UserAvatar from "../UserAvatar";
import { INPUT_CLS, type AssignableStaff, type StaffRef } from "../../utils/leads";

/**
 * Searchable owner picker backed by GET /leads/assignable-staff/?search=.
 * The list renders inline under the button (no portal) so it works inside
 * scrolling drawers and dialogs on phones.
 */
export default function AssignLeadSelect({
  value,
  onChange,
  excludeId,
  disabled = false,
}: {
  value: StaffRef | null;
  onChange: (v: StaffRef) => void;
  /** Hide this user from the list (e.g. the current owner when reassigning). */
  excludeId?: number | null;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [options, setOptions] = useState<AssignableStaff[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    customerApi
      .get<{ results: AssignableStaff[] }>("/leads/assignable-staff/", { params: debounced ? { search: debounced } : {} })
      .then((res) => {
        if (!cancelled) setOptions(Array.isArray(res?.results) ? res.results : []);
      })
      .catch((err: any) => {
        if (!cancelled) {
          setOptions([]);
          setError(err?.serverMessage || "Couldn't load staff");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, debounced]);

  // close on outside tap / Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: Event) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const visible = options.filter((o) => o.id !== excludeId);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={`${INPUT_CLS} flex items-center justify-between gap-2 text-left`}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {value ? (
          <span className="flex min-w-0 items-center gap-2">
            <UserAvatar name={value.name} role={value.role} />
            <span className="truncate">{value.name}</span>
            {value.role && <span className="shrink-0 text-xs text-gray-500">{value.role}</span>}
          </span>
        ) : (
          <span className="text-gray-400">Select owner…</span>
        )}
        <ChevronDown className="h-4 w-4 shrink-0 text-gray-400" />
      </button>

      {open && (
        <div className="mt-1 rounded-md border border-gray-200 bg-white shadow-lg">
          <div className="relative border-b p-2">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              autoFocus
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, mobile or code…"
              className="h-9 w-full rounded border border-gray-200 pl-8 pr-2 text-sm focus:border-[#635bff] focus:outline-none"
            />
          </div>
          <ul role="listbox" className="max-h-56 overflow-y-auto py-1">
            {loading ? (
              <li className="px-3 py-3 text-sm text-gray-500">Loading…</li>
            ) : error ? (
              <li className="px-3 py-3 text-sm text-red-600">{error}</li>
            ) : visible.length === 0 ? (
              <li className="px-3 py-3 text-sm text-gray-500">No staff found</li>
            ) : (
              visible.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={value?.id === o.id}
                    onClick={() => {
                      onChange({ id: o.id, name: o.name, role: o.role });
                      setOpen(false);
                      setSearch("");
                    }}
                    className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-gray-50 ${
                      value?.id === o.id ? "bg-[#635bff]/5" : ""
                    }`}
                  >
                    <UserAvatar name={o.name} role={o.role} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-gray-900">{o.name}</span>
                      <span className="block truncate text-xs text-gray-500">
                        {o.role}
                        {o.mobile ? ` · ${o.mobile}` : ""}
                      </span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
