import { X } from "lucide-react";
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { useText } from "./language.context";

const focusable =
  "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex='-1'])";

/** Only the two ends need code; the browser moves focus between them. The dialog itself counts as the first end because it has focus when the Modal opens. */
function trapTab(event: KeyboardEvent<HTMLElement>) {
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>(focusable)];
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) return;
  const active = document.activeElement;
  if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  } else if (event.shiftKey && (active === first || active === event.currentTarget)) {
    event.preventDefault();
    last.focus();
  }
}

/** Render it only while open. Close (X), Escape and a mouse-down on the backdrop call onClose; a mouse-down inside doesn't, so a drag that ends outside keeps it open. Tab and Shift+Tab wrap inside it. On unmount, focus returns to the element that had it when the Modal mounted. */
export function Modal(props: { title: string; onClose: () => void; children: ReactNode }) {
  const text = useText();
  const titleId = useId();
  const dialog = useRef<HTMLElement>(null);

  useEffect(() => {
    // Read here, not in render: a Modal that this one replaces has already returned focus by now.
    const opener = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => opener?.focus();
  }, []);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        // Keeps the browser from moving focus to the body after the opener got it back.
        event.preventDefault();
        props.onClose();
      }}
    >
      <section
        ref={dialog}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") props.onClose();
          else if (event.key === "Tab") trapTab(event);
        }}
      >
        <div className="modal-header">
          <h2 id={titleId}>{props.title}</h2>
          <button className="icon-button" onClick={props.onClose} aria-label={text.close}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {props.children}
      </section>
    </div>
  );
}
