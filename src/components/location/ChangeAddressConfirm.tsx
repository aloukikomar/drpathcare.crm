// Confirm for changing a booking's visit address (Map drawer + BookingEdit).
// The app's own dialog (ReasonConfirmModal: bottom sheet on phones, optional
// note saved as the change's remarks). "The phlebo is on the way" only when the
// phlebo is actually sharing (live / stale) for this visit.
import ReasonConfirmModal from "../ReasonConfirmModal";

type Props = {
  /** The address being switched to, or null when closed. */
  target: { line1?: string | null; line2?: string | null } | null;
  refText: string | null | undefined;
  onTheWay: boolean;
  onCancel: () => void;
  /** Throw to keep the dialog open (the server message is shown inline). */
  onConfirm: (remarks: string) => Promise<void>;
};

export default function ChangeAddressConfirm({ target, refText, onTheWay, onCancel, onConfirm }: Props) {
  const to = [target?.line1, target?.line2].filter(Boolean).join(", ");
  return (
    <ReasonConfirmModal
      open={!!target}
      title={onTheWay ? "The phlebo is on the way. Change the visit address?" : `Change the visit address for ${refText || "this booking"}?`}
      warning={onTheWay ? "The phlebo gets the new address on their phone." : undefined}
      confirmLabel="Change address"
      tone="primary"
      reasonPlaceholder="Note for the booking history (optional)"
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      {to ? (
        <>
          New address: <span className="break-words font-medium text-gray-900">{to}</span>
        </>
      ) : null}
    </ReasonConfirmModal>
  );
}
