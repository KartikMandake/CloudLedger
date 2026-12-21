import { useEffect, useRef } from 'react';

export default function ConfirmDialog({
  open,
  title,
  children,
  onClose,
  onConfirm,
  pending = false,
  confirmText = 'Confirm',
}) {
  const ref = useRef(null);
  useEffect(() => {
    if (open && !ref.current.open) ref.current.showModal();
    else if (!open && ref.current.open) ref.current.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="confirmation-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-line bg-canvas p-6 text-ink shadow-xl backdrop:bg-ink/50"
    >
      <h2 id="confirmation-title" className="text-lg font-semibold">
        {title}
      </h2>
      <div className="my-5 text-sm leading-6 text-muted">{children}</div>
      <div className="flex justify-end gap-3">
        <button className="room-secondary" disabled={pending} onClick={onClose}>
          Cancel
        </button>
        <button className="room-button" disabled={pending} onClick={onConfirm}>
          {pending ? 'Working…' : confirmText}
        </button>
      </div>
    </dialog>
  );
}
