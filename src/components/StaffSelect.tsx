import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, Check, Users } from "lucide-react";

export type StaffSelectOption = {
  id: number | null; // null = "All staff"
  name: string;
  role?: string;
  has_team?: boolean;
};

interface StaffSelectProps {
  options: StaffSelectOption[];
  value: number | null;
  onChange: (option: StaffSelectOption) => void;
  className?: string;
  /** Opt-in: 36px-tall trigger to match compact toolbars. */
  compact?: boolean;
}

/**
 * Lightweight searchable dropdown (no external deps).
 * Shows name as primary text and role as secondary text.
 */
const StaffSelect: React.FC<StaffSelectProps> = ({
  options,
  value,
  onChange,
  className = "",
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = options.find((o) => o.id === value) || null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        (o.role || "").toLowerCase().includes(q)
    );
  }, [options, query]);

  // close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const openMenu = () => {
    setQuery("");
    setHighlight(0);
    setOpen(true);
    // focus search after render
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const choose = (o: StaffSelectOption) => {
    setOpen(false);
    setQuery("");
    if (o.id !== value) onChange(o);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const o = filtered[highlight];
      if (o) choose(o);
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openMenu())}
        className={`w-full px-3 ${compact ? "h-9" : "py-2"} border rounded-md text-sm bg-white flex items-center gap-2 text-left`}
      >
        <Users className="w-4 h-4 shrink-0 text-gray-500" />
        <span className="flex-1 truncate">
          {selected ? selected.name : "Select staff"}
          {selected?.role && (
            <span className="ml-1 text-xs text-gray-400">· {selected.role}</span>
          )}
        </span>
        <ChevronDown className="w-4 h-4 shrink-0 text-gray-400" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 sm:left-auto sm:right-0 sm:w-72 mt-2 z-50 bg-white border rounded-lg shadow-xl">
          <div className="p-2 border-b">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-gray-400" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setHighlight(0);
                }}
                onKeyDown={onKeyDown}
                placeholder="Search staff"
                className="w-full border rounded pl-8 pr-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <div className="px-3 py-2 text-sm text-gray-500">No staff found</div>
            ) : (
              filtered.map((o, i) => (
                <div
                  key={o.id ?? "all"}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                  onMouseEnter={() => setHighlight(i)}
                  className={`px-3 py-2 cursor-pointer flex items-center gap-2 ${
                    i === highlight ? "bg-gray-50" : ""
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div
                      className={`text-sm truncate ${
                        o.id === null ? "font-semibold" : "font-medium"
                      }`}
                    >
                      {o.name}
                    </div>
                    {o.role && (
                      <div className="text-xs text-gray-500 truncate">{o.role}</div>
                    )}
                  </div>
                  {o.id === value && (
                    <Check className="w-4 h-4 text-[#635bff] shrink-0" />
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default StaffSelect;
