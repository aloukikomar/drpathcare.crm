import {
  Download,
  File,
  FileImage,
  FlaskConical,
  Pill,
  Receipt,
  ReceiptText,
  type LucideIcon,
} from "lucide-react";

/** One entry from GET /booking-documents/?booking=<id> (BookingDocumentSerializer). */
export type BookingDocumentEntry = {
  id?: number | string;
  name?: string | null;
  description?: string | null;
  doc_type?: string | null;
  file_url?: string | null;
  uploaded_by_name?: string | null;
  created_at?: string | null;
};

const TYPES: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  invoice: { label: "Invoice", icon: ReceiptText, tone: "bg-blue-100 text-blue-700" },
  lab_report: { label: "Lab report", icon: FlaskConical, tone: "bg-violet-100 text-violet-700" },
  cash_receipt: { label: "Cash receipt", icon: Receipt, tone: "bg-emerald-100 text-emerald-700" },
  prescription: { label: "Prescription", icon: Pill, tone: "bg-pink-100 text-pink-700" },
};

/** File extension from a (possibly signed) URL, e.g. "pdf". */
function fileExt(url?: string | null): string | null {
  if (!url) return null;
  const path = url.split("?")[0];
  const m = path.match(/\.([a-z0-9]{2,5})$/i);
  return m ? m[1].toLowerCase() : null;
}

const IMAGE_EXT = new Set(["jpg", "jpeg", "png", "webp", "gif", "heic"]);

const when = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

export default function BookingDocumentItem({ doc }: { doc: BookingDocumentEntry }) {
  const ext = fileExt(doc.file_url);
  const known = TYPES[(doc.doc_type || "").toLowerCase()];
  const isImage = ext ? IMAGE_EXT.has(ext) : false;
  const Icon = known?.icon || (isImage ? FileImage : File);
  const tone = known?.tone || "bg-gray-100 text-gray-600";
  const typeLabel = known?.label || (doc.doc_type ? doc.doc_type.replace(/_/g, " ") : "Other");

  return (
    <div className="flex gap-3">
      <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${tone}`}>
        <Icon className="h-4 w-4" aria-hidden />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-gray-900" title={doc.name || undefined}>
              {doc.name || "Untitled document"}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
              <span className="rounded bg-gray-100 px-1.5 py-px text-[11px] capitalize text-gray-600">{typeLabel}</span>
              {ext && <span className="uppercase">{ext}</span>}
            </div>
          </div>

          {doc.file_url && (
            <button
              type="button"
              title="Open / download"
              aria-label={`Open ${doc.name || "document"}`}
              onClick={(e) => {
                e.stopPropagation();
                window.open(doc.file_url as string, "_blank");
              }}
              className="shrink-0 rounded-md p-1.5 text-violet-600 hover:bg-violet-50"
            >
              <Download className="h-4 w-4" />
            </button>
          )}
        </div>

        {doc.description && (
          <div className="mt-2 rounded-md bg-gray-50 px-2.5 py-1.5 text-xs text-gray-600 break-words">{doc.description}</div>
        )}

        <div className="mt-1.5 text-xs text-gray-500">
          {doc.uploaded_by_name ? `Uploaded by ${doc.uploaded_by_name}` : "Uploaded automatically"}
          {when(doc.created_at) && ` · ${when(doc.created_at)}`}
        </div>
      </div>
    </div>
  );
}
