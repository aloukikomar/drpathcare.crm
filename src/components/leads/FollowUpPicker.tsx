import { INPUT_CLS, followUpPresets, toDateTimeInput } from "../../utils/leads";

/**
 * datetime-local input + quick chips (In 1 hour, Today 6 PM — hidden after
 * 5:30 PM —, Tomorrow 10 AM, Clear). Value is the raw datetime-local string
 * ("" = none). Chips wrap on phones.
 */
export default function FollowUpPicker({
  value,
  onChange,
  error,
  id,
  showClear = true,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  id?: string;
  showClear?: boolean;
}) {
  const presets = followUpPresets();
  const min = (() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return toDateTimeInput(d);
  })();
  const chip =
    "inline-flex h-9 items-center rounded-full border px-3 text-xs font-medium transition-colors";
  return (
    <div>
      <input
        id={id}
        type="datetime-local"
        className={`${INPUT_CLS} ${error ? "border-red-400" : ""}`}
        value={value}
        min={min}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => onChange(p.value)}
            className={`${chip} ${
              value === p.value
                ? "border-[#635bff] bg-[#635bff]/10 text-[#635bff]"
                : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
            }`}
          >
            {p.label}
          </button>
        ))}
        {showClear && (
          <button
            type="button"
            onClick={() => onChange("")}
            disabled={!value}
            className={`${chip} border-gray-200 bg-white text-gray-500 hover:bg-gray-50 disabled:opacity-40`}
          >
            Clear
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
