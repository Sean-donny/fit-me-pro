'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './app-icon';

export default function DeleteEntryControl({
  entryId,
  name,
  onDelete,
}: {
  entryId: string;
  name: string;
  onDelete: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const dialogId = `delete-log-${entryId}`;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (confirming && !dialog.open) {
      dialog.showModal();
      cancelButtonRef.current?.focus();
    } else if (!confirming && dialog.open) {
      dialog.close();
      triggerRef.current?.focus();
    }
  }, [confirming]);

  function closeConfirmation() {
    if (busy) return;
    setConfirming(false);
    setError('');
  }

  async function confirmDelete() {
    setError('');
    setBusy(true);
    try {
      await onDelete();
      setConfirming(false);
      dialogRef.current?.close();
      document.getElementById('main-content')?.focus();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The log could not be deleted.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="delete-entry-control">
      <button
        ref={triggerRef}
        type="button"
        className="entry-delete-trigger"
        aria-label={`Delete ${name} log`}
        aria-haspopup="dialog"
        aria-expanded={confirming}
        aria-controls={dialogId}
        onClick={() => {
          setError('');
          setConfirming(true);
        }}
      >
        <Icon name="close" size={15} />
      </button>
      <dialog
        ref={dialogRef}
        id={dialogId}
        className="delete-confirmation-dialog"
        aria-labelledby={`${dialogId}-title`}
        aria-describedby={`${dialogId}-description`}
        onCancel={(event) => {
          event.preventDefault();
          closeConfirmation();
        }}
      >
        <h2 id={`${dialogId}-title`}>Delete this log?</h2>
        <p id={`${dialogId}-description`}>
          Delete “{name}” and its saved details? This cannot be undone.
        </p>
        {error && <p className="account-form-error" role="alert">{error}</p>}
        <div className="delete-confirmation-actions">
          <button
            ref={cancelButtonRef}
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={closeConfirmation}
          >
            Keep log
          </button>
          <button type="button" className="delete-entry-confirm-button" disabled={busy} onClick={() => void confirmDelete()}>
            {busy ? 'Deleting…' : 'Delete log'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
