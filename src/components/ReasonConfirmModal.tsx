import { useState } from "react";
import { AlertTriangle, X } from "lucide-react";

type Props = {
  open: boolean;
  title: string;
  /** Context shown above the reason box (e.g. booking ref + customer). */
  children?: React.ReactNode;
  /** Optional warning box (amber), e.g. "This booking has payments…". */
  warning?: React.ReactNode;
  confirmLabel: string;
  /** "danger" = red confirm button (deactivate / remove), "primary" = brand (restore). */
  tone?: "danger" | "primary";
  /** Minimum reason length; 0 = reason optional. */
  minReasonLength?: number;
  reasonPlaceholder?: string;
  onCancel: () => void;
  /** Throw (or reject) to keep the modal open; the error's serverMessage is shown inline. */
  onConfirm: (reason: string) => Promise<void>;
};

/**
 * Confirm dialog with a reason textarea. On phones it is a full-width bottom
 * sheet with 50/50 buttons; from `sm` up a centred card. Sits above drawers (z-[70]).
 */
export default function ReasonConfirmModal(props: Props) {
  // Mount the body only while open, so every opening starts with a fresh reason/error.
  return props.open ? <ModalBody {...props} /> : null;
}

function ModalBody({
  title,
  children,
  warning,
  confirmLabel,
  tone = "danger",
  minReasonLength = 0,
  reasonPlaceholder,
  onCancel,
  onConfirm,
}: Props) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = reason.trim();
  const tooShort = trimmed.length < minReasonLength;
  const required = minReasonLength > 0;

  const submit = async () => {
    if (tooShort || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(trimmed);
    } catch (err: any) {
      setError(err?.serverMessage || err?.message || "Something went wrong");
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      onClick={(e) => {
        e.stopPropagation();
        if (!busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90dvh] w-full overflow-y-auto rounded-t-xl bg-white p-4 shadow-xl sm:max-w-md sm:rounded-xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h3 className="text-base font-semibold text-gray-900">{title}</h3>
          <button
            type="button"
            aria-label="Close"
            onClick={onCancel}
            disabled={busy}
            className="-m-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {children && <div className="mb-3 text-sm text-gray-700">{children}</div>}

        {warning && (
          <div className="mb-3 flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-px h-4 w-4 shrink-0" aria-hidden />
            <div className="min-w-0 break-words">{warning}</div>
          </div>
        )}

        <label className="mb-1 block text-sm font-medium text-gray-700">
          Reason {required ? <span className="text-red-600">*</span> : <span className="font-normal text-gray-400">(optional)</span>}
        </label>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          autoFocus
          placeholder={reasonPlaceholder}
          className="w-full resize-y rounded-md border px-3 py-2 text-sm focus:border-[#635bff] focus:outline-none"
        />
        {required && (
          <p className={`mt-1 text-xs ${tooShort ? "text-gray-500" : "text-green-700"}`}>
            At least {minReasonLength} characters.
          </p>
        )}

        {error && (
          <p role="alert" className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 break-words">
            {error}
          </p>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="h-10 rounded-md border bg-white text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={tooShort || busy}
            className={`h-10 rounded-md text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50 ${
              tone === "danger" ? "bg-red-600 hover:bg-red-700" : "bg-[#635bff] hover:opacity-90"
            }`}
          >
            {busy ? "Please wait…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
