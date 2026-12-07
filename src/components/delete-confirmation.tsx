import { useId, useRef } from "react";
import { Trash2 } from "lucide-react";

export function DeleteConfirmation({
  label,
  title,
  description,
  disabled,
  onConfirm,
}: {
  label: string;
  title: string;
  description: string;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();

  return (
    <>
      <button
        type="button"
        className="textlink danger"
        disabled={disabled}
        onClick={() => dialog.current?.showModal()}
      >
        <Trash2 aria-hidden="true" /> {label}
      </button>
      <dialog
        ref={dialog}
        className="delete-dialog"
        aria-labelledby={id + "-title"}
        aria-describedby={id + "-description"}
      >
        <h2 id={id + "-title"}>{title}</h2>
        <p id={id + "-description"}>{description}</p>
        <div className="delete-actions">
          <button
            type="button"
            className="btn outline"
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn delete-confirm"
            disabled={disabled}
            onClick={() => {
              dialog.current?.close();
              onConfirm();
            }}
          >
            {label}
          </button>
        </div>
      </dialog>
    </>
  );
}
