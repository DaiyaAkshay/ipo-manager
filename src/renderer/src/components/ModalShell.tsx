import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * The frame every dashboard dialog sits in: backdrop plus box.
 *
 * While it is open everything behind it is inert, so Tab stays in the dialog
 * and screen readers don't wander out of it. The dialog is named by its
 * .modal-head and takes the focus unless a field inside already has it. On
 * close, focus goes back to whatever opened it instead of dropping to the top
 * of the page.
 */
export function ModalShell({ className = '', onBackdrop, children }: {
  className?: string;
  onBackdrop: () => void;
  children: ReactNode;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  // Read during the first render: an autoFocus field inside takes the focus
  // before any effect runs.
  const [opener] = useState(() => document.activeElement);

  useEffect(() => {
    const box = boxRef.current;
    if (box && !box.contains(document.activeElement)) box.focus({ preventScroll: true });
    const overlay = overlayRef.current;
    const behind = Array.from(overlay?.parentElement?.children ?? [])
      .filter((el): el is HTMLElement => el instanceof HTMLElement && el.matches('aside, main') && !el.inert);
    behind.forEach(el => { el.inert = true; });
    return () => {
      behind.forEach(el => { el.inert = false; });
      // Unless something else has taken the focus meanwhile.
      const active = document.activeElement;
      if ((!active || active === document.body) && opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);

  // One frame serves every dialog, so look the heading up after each render.
  useEffect(() => {
    const box = boxRef.current;
    const head = box?.querySelector<HTMLElement>('.modal-head');
    if (!box) return;
    if (head) {
      if (!head.id) head.id = 'modal-head';
      box.setAttribute('aria-labelledby', head.id);
    } else {
      box.removeAttribute('aria-labelledby');
    }
  });

  return (
    <div ref={overlayRef} className="modal-overlay" onClick={onBackdrop}>
      <div
        ref={boxRef}
        className={`modal ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        onClick={e => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
