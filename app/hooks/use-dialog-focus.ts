import { useEffect, useRef, type KeyboardEvent } from 'react';

const focusableSelector = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

type ReturnFocusRef = { current: HTMLElement | null };

export function useDialogFocus<T extends HTMLElement = HTMLElement>(returnFocusRef?: ReturnFocusRef) {
  const dialogRef = useRef<T>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const fallbackTarget = returnFocusRef?.current;
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector))
      .filter((element) => element.getClientRects().length > 0);
    const initialFocus = dialog.querySelector<HTMLElement>('[autofocus]') ?? focusable[0] ?? dialog;
    initialFocus.focus();

    return () => {
      const target = previousFocus?.isConnected ? previousFocus : fallbackTarget;
      if (target?.isConnected) target.focus();
    };
  }, [returnFocusRef]);

  return dialogRef;
}

export function handleDialogKeyDown(event: KeyboardEvent<HTMLElement>, onClose?: () => void) {
  if (event.key === 'Escape') {
    event.preventDefault();
    onClose?.();
    return;
  }

  if (event.key !== 'Tab') return;

  const dialog = event.currentTarget;
  const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector))
    .filter((element) => element.getClientRects().length > 0);

  if (focusable.length === 0) {
    event.preventDefault();
    dialog.focus();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const activeElement = document.activeElement;

  if (event.shiftKey && (activeElement === first || activeElement === dialog)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (activeElement === last || !dialog.contains(activeElement))) {
    event.preventDefault();
    first.focus();
  }
}
