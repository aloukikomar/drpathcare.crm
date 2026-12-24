import { useState } from "react";
import CommonDrawer from "./CommonDrawer";
import BookingDocumentItem, { type BookingDocumentEntry } from "./BookingDocumentItem";
import ReasonConfirmModal from "./ReasonConfirmModal";
import { customerApi } from "../api/axios";

type Pending = {
  mode: "remove" | "restore";
  doc: BookingDocumentEntry;
  refresh: () => void;
} | null;

/**
 * Documents drawer for one booking. Admins can soft-remove a document
 * (DELETE /booking-documents/<id>/?reason=) and, with "Show removed"
 * (?include_inactive=1), restore one (POST /booking-documents/<id>/restore/).
 * Nothing is deleted from storage; the backend only flags the row.
 */
export default function BookingDocumentsDrawer({
  open,
  bookingId,
  isAdmin,
  onClose,
  onChanged,
}: {
  open: boolean;
  bookingId: string | number | null;
  isAdmin: boolean;
  onClose: () => void;
  /** Called after a remove (-1) or restore (+1), e.g. to refresh the row's document_count. */
  onChanged?: (delta: number) => void;
}) {
  const [showRemoved, setShowRemoved] = useState(false);
  const [pending, setPending] = useState<Pending>(null);

  const close = () => {
    setShowRemoved(false);
    setPending(null);
    onClose();
  };

  const apiUrl = bookingId
    ? `/booking-documents/?booking=${bookingId}&page_size=100${isAdmin && showRemoved ? "&include_inactive=1" : ""}`
    : null;

  const docName = pending?.doc
    ? `${pending.doc.name || "Untitled document"}${pending.doc.doc_type ? ` (${pending.doc.doc_type.replace(/_/g, " ")})` : ""}`
    : "";

  return (
    <>
      <CommonDrawer
        open={open}
        onClose={close}
        apiUrl={apiUrl}
        heading="Documents"
        noDataMsg={showRemoved ? "No documents" : "No documents uploaded"}
        noDataSubMsg="Upload related files such as reports or receipts"
        topContent={
          isAdmin ? (
            <label className="inline-flex min-h-9 cursor-pointer select-none items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#635bff]"
                checked={showRemoved}
                onChange={(e) => setShowRemoved(e.target.checked)}
              />
              Show removed
            </label>
          ) : undefined
        }
        renderItem={(doc: BookingDocumentEntry, refreshList: () => void) => (
          <BookingDocumentItem
            doc={doc}
            onRemove={isAdmin ? () => setPending({ mode: "remove", doc, refresh: refreshList }) : undefined}
            onRestore={isAdmin ? () => setPending({ mode: "restore", doc, refresh: refreshList }) : undefined}
          />
        )}
      />

      <ReasonConfirmModal
        open={!!pending}
        title={pending?.mode === "restore" ? "Restore document?" : "Remove document?"}
        confirmLabel={pending?.mode === "restore" ? "Restore" : "Remove"}
        tone={pending?.mode === "restore" ? "primary" : "danger"}
        reasonPlaceholder={pending?.mode === "restore" ? undefined : "e.g. wrong patient, duplicate upload"}
        onCancel={() => setPending(null)}
        onConfirm={async (reason) => {
          if (!pending?.doc.id) return;
          const id = pending.doc.id;
          if (pending.mode === "remove") {
            await customerApi.delete(`/booking-documents/${id}/`, { params: reason ? { reason } : {} });
            onChanged?.(-1);
          } else {
            await customerApi.post(`/booking-documents/${id}/restore/`, reason ? { reason } : {});
            onChanged?.(1);
          }
          const refresh = pending.refresh;
          setPending(null);
          refresh();
        }}
      >
        <p className="break-words font-medium text-gray-900">{docName}</p>
        <p className="mt-1 text-xs text-gray-500">
          {pending?.mode === "restore"
            ? "The document becomes visible to staff and the customer again."
            : "Hidden from staff, the app and the customer's reports. The file itself is kept and an Admin can restore it."}
        </p>
      </ReasonConfirmModal>
    </>
  );
}
