import { useEffect, useState } from "react";
import { Check, Plus, Search, X } from "lucide-react";
import { customerApi } from "../../api/axios";
import { MAX_ITEMS, estimateValue, formatAmount, productKey, type PickedProduct, type ProductType } from "../../utils/leads";

/**
 * Tests / packages picker for leads: segmented toggle, debounced search
 * (/crm/lab-tests/ or /crm/lab-packages/, page_size 10), result list with
 * price/offer, selected chips with ×, running estimated value.
 */
export default function ProductPicker({
  value,
  onChange,
}: {
  value: PickedProduct[];
  onChange: (v: PickedProduct[]) => void;
}) {
  const [mode, setMode] = useState<ProductType>("lab_test");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);

  const showResults = focused || debounced.length > 0;

  useEffect(() => {
    if (!showResults) return;
    let cancelled = false;
    setLoading(true);
    const endpoint = mode === "lab_test" ? "/crm/lab-tests/" : "/crm/lab-packages/";
    customerApi
      .get(endpoint, { params: { page_size: 10, search: debounced || undefined } })
      .then((res: any) => {
        const list = res?.results ?? res?.data?.results ?? res?.data ?? [];
        if (!cancelled) setResults(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setResults([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, debounced, showResults]);

  const selectedKeys = new Set(value.map(productKey));
  const full = value.length >= MAX_ITEMS;

  const toggle = (p: any) => {
    const item: PickedProduct = {
      product_type: mode,
      product_id: Number(p.id),
      name: p.name ?? p.title ?? `Item #${p.id}`,
      price: p.price ?? null,
      offer_price: p.offer_price ?? null,
      available: true,
    };
    const k = productKey(item);
    if (selectedKeys.has(k)) onChange(value.filter((v) => productKey(v) !== k));
    else if (!full) onChange([...value, item]);
  };

  const total = estimateValue(value);

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <div className="inline-flex h-10 shrink-0 rounded-md border bg-white p-0.5 text-sm">
          {(["lab_test", "lab_package"] as ProductType[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded px-3 ${mode === m ? "bg-[#635bff] text-white" : "text-gray-600 hover:bg-gray-50"}`}
            >
              {m === "lab_test" ? "Tests" : "Packages"}
            </button>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setFocused(true)}
            placeholder={mode === "lab_test" ? "Search tests…" : "Search packages…"}
            className="h-10 w-full rounded-md border border-gray-300 pl-9 pr-2 text-sm focus:border-[#635bff] focus:outline-none focus:ring-1 focus:ring-[#635bff]"
          />
        </div>
      </div>

      {showResults && (
        <div className="rounded-md border border-gray-200">
          <div className="flex items-center justify-between border-b bg-gray-50 px-3 py-1.5 text-xs text-gray-500">
            <span>{full ? `Maximum ${MAX_ITEMS} items` : "Tap to add or remove"}</span>
            <button
              type="button"
              onClick={() => {
                setFocused(false);
                setQuery("");
              }}
              className="font-medium text-gray-600 hover:text-gray-900"
            >
              Done
            </button>
          </div>
          <ul className="max-h-52 overflow-y-auto">
            {loading ? (
              <li className="px-3 py-3 text-center text-sm text-gray-500">Loading…</li>
            ) : results.length === 0 ? (
              <li className="px-3 py-3 text-center text-sm text-gray-500">No results found</li>
            ) : (
              results.map((p) => {
                const picked = selectedKeys.has(`${mode}-${p.id}`);
                const price = Number(p.price ?? 0);
                const offer = p.offer_price != null ? Number(p.offer_price) : null;
                return (
                  <li key={p.id} className="border-b last:border-b-0">
                    <button
                      type="button"
                      disabled={!picked && full}
                      onClick={() => toggle(p)}
                      className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm disabled:opacity-50 ${
                        picked ? "bg-[#635bff]/5" : "hover:bg-gray-50"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                          picked ? "border-[#635bff] bg-[#635bff] text-white" : "border-gray-300 text-gray-400"
                        }`}
                      >
                        {picked ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-gray-900">{p.name ?? p.title}</span>
                        {mode === "lab_package" && Array.isArray(p.tests) && (
                          <span className="block text-xs text-gray-500">Contains {p.tests.length} tests</span>
                        )}
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        <span className="block font-semibold">{formatAmount(offer ?? price)}</span>
                        {offer != null && offer < price && (
                          <span className="block text-xs text-gray-400 line-through">{formatAmount(price)}</span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}

      {value.length > 0 && (
        <div>
          <div className="flex flex-wrap gap-1.5">
            {value.map((v) => (
              <span
                key={productKey(v)}
                className={`inline-flex max-w-full items-center gap-1 rounded-full border py-1 pl-2.5 pr-1 text-xs ${
                  v.available === false
                    ? "border-gray-200 bg-gray-50 text-gray-400 line-through"
                    : v.product_type === "lab_package"
                      ? "border-violet-200 bg-violet-50 text-violet-800"
                      : "border-blue-200 bg-blue-50 text-blue-800"
                }`}
                title={v.available === false ? "No longer available" : undefined}
              >
                <span className="truncate">{v.name}</span>
                <span className="shrink-0 tabular-nums opacity-70">{formatAmount(v.offer_price ?? v.price)}</span>
                <button
                  type="button"
                  aria-label={`Remove ${v.name}`}
                  onClick={() => onChange(value.filter((x) => productKey(x) !== productKey(v)))}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:bg-black/5"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
          <div className="mt-1.5 text-xs text-gray-600">
            {value.length} item{value.length === 1 ? "" : "s"} · Estimated value{" "}
            <span className="font-semibold tabular-nums text-gray-900">{formatAmount(total)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
