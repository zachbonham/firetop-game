import { useEffect, useRef, type ReactNode } from "react";

/**
 * A modal built on the native <dialog>: showModal() makes the rest of the page inert (so
 * Tab stays inside), Escape closes it, and focus goes back to where it was when it closes.
 * Clicking the backdrop (the dialog itself, outside its content) closes it too.
 * Initial focus goes to the element marked `data-autofocus`, else the first control.
 */
export function Modal({ onClose, className, labelledBy, label, children }: {
  onClose: () => void;
  className?: string;
  labelledBy?: string;
  label?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!el.open) el.showModal();
    el.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onCancel = (e: Event) => { e.preventDefault(); close.current(); };
    el.addEventListener("cancel", onCancel);
    return () => {
      el.removeEventListener("cancel", onCancel);
      if (el.open) el.close();
      if (before?.isConnected) before.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={className}
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : label}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {children}
    </dialog>
  );
}
