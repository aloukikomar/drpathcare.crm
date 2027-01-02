// "Ask geolocation" panel: makes / shows the customer's no-login address link.
// Bottom sheet on phones (360 px), centred dialog on desktop. Flow:
// status → (pick an address) → Ask geolocation → link + Copy + email line;
// an existing link shows its status line, Copy (URL from status/) and New link.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { Check, Copy, Link2, Loader2, MapPin, RefreshCw, X } from "lucide-react";
import Portal from "../Portal";
import {
  copyText,
  createLink,
  deadText,
  emailLine,
  getLinkStatus,
  linkErrorText,
  statusLine,
  type LinkAddress,
  type LinkStatus,
  type LinkTarget,
} from "../../api/locationLinks";

type Props = { target: LinkTarget; title?: string; onClose: () => void };

export default function AskLocationPanel({ target, title, onClose }: Props) {
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [canCreate, setCanCreate] = useState(true);
  const [reason, setReason] = useState<string | null>(null);
  const [addresses, setAddresses] = useState<LinkAddress[]>([]);
  const [links, setLinks] = useState<LinkStatus[]>([]);
  const [addrId, setAddrId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // The link just made / fetched for Copy (kept only while the panel is open)
  const [url, setUrl] = useState<string | null>(null);
  const [created, setCreated] = useState<{ email: ReturnType<typeof emailLine>; valid: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const closeBtn = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadErr(null);
    try {
      const s = await getLinkStatus(target);
      setCanCreate(s.can_create);
      setReason(s.reason);
      setAddresses(s.addresses);
      setLinks(s.links);
      setAddrId((cur) => cur ?? s.links[0]?.address_id ?? s.addresses.find((a) => a.is_default)?.id ?? s.addresses[0]?.id ?? null);
    } catch (e) {
      setLoadErr(linkErrorText(e, "Couldn't load the link status."));
    } finally {
      setLoading(false);
    }
  }, [target]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The link for the chosen address (or the only one when the server sends no address list)
  const link = links.find((l) => addrId == null || l.address_id == null || l.address_id === addrId) || null;
  const dead = link ? deadText(String(link.status)) : null;
  const multi = addresses.length > 1;

  const create = async () => {
    setBusy(true);
    setErr(null);
    setConfirmNew(false);
    try {
      const r = await createLink(target, multi ? addrId : null);
      setUrl(r.url || null);
      setCreated({ email: emailLine(r.email), valid: r.valid_text });
      setLinks((ls) => [r.link, ...ls.filter((l) => l.address_id !== r.link.address_id)]);
      setCopied(false);
    } catch (e: any) {
      const d = e?.response?.data;
      if ((d?.code === "address_required" || d?.code === "address_not_customer") && Array.isArray(d.addresses)) {
        setAddresses(d.addresses.map((a: any) => ({ id: Number(a.id), label: String(a.label ?? ""), is_default: !!a.is_default })));
        setErr("Pick the address to ask about.");
      } else setErr(linkErrorText(e, "Couldn't make the link."));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    setErr(null);
    // status/ sends the current link's URL again (stored encrypted on the server)
    const u = url || link?.url || null;
    if (!u) {
      setErr("Couldn't get the link. Make a new link instead.");
      return;
    }
    if (!url) setUrl(u);
    if (!u) return;
    if (await copyText(u)) {
      setCopied(true);
      toast.success("Link copied");
    } else setErr("Couldn't copy. Select the link and copy it.");
  };

  const heading = title || "Ask geolocation";

  return (
    <Portal>
      {/* Portal events still bubble to React parents (table rows): stop them here */}
      <div onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
      <div className="fixed inset-0 z-[80] bg-black/40" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        className="fixed inset-x-0 bottom-0 z-[81] max-h-[90vh] overflow-y-auto rounded-t-2xl bg-white p-4 shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[440px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl"
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
              <MapPin className="h-5 w-5 shrink-0 text-primary" /> {heading}
            </h2>
            <p className="mt-0.5 text-sm text-gray-600">
              A link the customer opens (no login) to check their address and set their location on the map.
            </p>
          </div>
          <button ref={closeBtn} type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md hover:bg-gray-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 space-y-3 text-sm">
          {loading ? (
            <p className="flex items-center gap-2 text-gray-600">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </p>
          ) : loadErr ? (
            <div>
              <p className="text-red-600">{loadErr}</p>
              <button type="button" onClick={load} className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-md border px-3 text-gray-700 hover:bg-gray-50">
                <RefreshCw className="h-4 w-4" /> Try again
              </button>
            </div>
          ) : (
            <>
              {/* Address picker (customer / lead / enquiry with several addresses) */}
              {multi && (
                <div>
                  <label htmlFor="ask-loc-addr" className="mb-1 block font-medium text-gray-800">
                    Address
                  </label>
                  <select
                    id="ask-loc-addr"
                    value={addrId ?? ""}
                    onChange={(e) => {
                      setAddrId(Number(e.target.value) || null);
                      setUrl(null);
                      setCreated(null);
                      setCopied(false);
                      setErr(null);
                    }}
                    className="min-h-[44px] w-full rounded-md border border-gray-300 bg-white px-2 text-sm"
                  >
                    {addresses.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                        {a.is_default ? " (default)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {!multi && addresses[0]?.label && <p className="break-words text-gray-700">{addresses[0].label}</p>}

              {/* Existing link: status */}
              {link && !url && (
                <div className="rounded-lg border bg-gray-50 p-3">
                  <p className="break-words text-gray-800">{statusLine(link)}</p>
                  {dead ? (
                    <p className="mt-1 text-amber-700">{dead}</p>
                  ) : (
                    link.email?.status && link.email.status !== "sent" && emailLine(link.email) && (
                      <p className="mt-1 text-gray-600">{emailLine(link.email)!.text}</p>
                    )
                  )}
                </div>
              )}

              {/* Just made / fetched: the link */}
              {url && (
                <div className="rounded-lg border border-green-200 bg-green-50 p-3">
                  {created?.email && (
                    <p className={`mb-2 ${created.email.tone === "ok" ? "text-green-800" : "text-amber-800"}`}>{created.email.text}</p>
                  )}
                  <div className="flex gap-2">
                    <input
                      readOnly
                      value={url}
                      onFocus={(e) => e.currentTarget.select()}
                      aria-label="Customer link"
                      className="min-h-[44px] min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2 text-xs text-gray-800"
                    />
                    <button
                      type="button"
                      onClick={copy}
                      className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 font-medium text-white"
                    >
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                  {(created?.valid || link?.valid_text) && <p className="mt-2 text-xs text-gray-600">{created?.valid || link?.valid_text}</p>}
                </div>
              )}

              {err && <p className="text-red-600">{err}</p>}

              {/* Actions */}
              {!canCreate ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800">{reason || "You can't ask for this customer's location."}</p>
              ) : confirmNew ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <p className="text-amber-900">The customer's old link will stop working.</p>
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={() => setConfirmNew(false)} className="min-h-[44px] flex-1 rounded-md border bg-white px-3 text-gray-700">
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={create}
                      disabled={busy}
                      className="min-h-[44px] flex-1 rounded-md bg-primary px-3 font-medium text-white disabled:opacity-60"
                    >
                      Make new link
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {!link ? (
                    <button
                      type="button"
                      onClick={create}
                      disabled={busy || (multi && !addrId)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-3 font-medium text-white disabled:opacity-60"
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} Ask geolocation
                    </button>
                  ) : (
                    <>
                      {!url && !dead && (
                        <button
                          type="button"
                          onClick={copy}
                          disabled={busy}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-3 font-medium text-white disabled:opacity-60"
                        >
                          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />} Copy link
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => (dead ? create() : setConfirmNew(true))}
                        disabled={busy}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md border border-primary px-3 font-medium text-primary hover:bg-primary/5 disabled:opacity-60"
                      >
                        <RefreshCw className="h-4 w-4" /> New link
                      </button>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      </div>
    </Portal>
  );
}
