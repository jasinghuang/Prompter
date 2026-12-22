import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function Dialog({ label, onClose, drawer = false, children }: {
  label: string;
  onClose: () => void;
  drawer?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    // Keep an input ready for typing; otherwise announce the dialog before its controls.
    const active = document.activeElement;
    if (!(active instanceof HTMLElement && dialog.contains(active) && active.matches('input, textarea, select'))) {
      const heading = dialog.querySelector<HTMLElement>('h1, h2, h3, [role="heading"]');
      if (heading) {
        heading.tabIndex = -1;
        heading.dataset.dialogHeading = '';
      }
      (heading ?? dialog).focus({ preventScroll: true });
    }
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      // Background controls can remain inert until React finishes closing the dialog.
      queueMicrotask(() => {
        if (opener?.isConnected) opener.focus({ preventScroll: true });
      });
    };
  }, []);

  return createPortal(
    <dialog
      ref={ref}
      aria-label={label}
      tabIndex={-1}
      className={`modal-frame ${drawer ? 'is-drawer' : ''}`}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      {children}
    </dialog>,
    document.body,
  );
}
