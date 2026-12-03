"use client";

import { useMutation } from "convex/react";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { getErrorCode, getErrorMessage } from "@/lib/errors";
import type { Id } from "@/convex/_generated/dataModel";

type RemoveToolDialogProps = {
  tool: { _id: Id<"tools">; name: string };
  // Admins moderate other people's listings through their own mutation; both
  // apply the same loan rules on the server.
  asAdmin?: boolean;
  onClose: () => void;
  onRemoved: (toolName: string) => void;
};

export function RemoveToolDialog({
  tool,
  asAdmin = false,
  onClose,
  onRemoved,
}: RemoveToolDialogProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const removeOwnTool = useMutation(api.tools.removeTool);
  const removeAnyTool = useMutation(api.admin.removeAnyTool);
  const removeTool = asAdmin ? removeAnyTool : removeOwnTool;
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  async function handleRemove() {
    if (isRemoving) {
      return;
    }
    setSubmitError(null);
    setIsRemoving(true);
    try {
      await removeTool({ toolId: tool._id });
      onRemoved(tool.name);
    } catch (error: unknown) {
      const code = getErrorCode(error);
      const log = JSON.stringify({ event: "tool_remove_failed", code });
      // TOOL_ON_LOAN and friends are expected outcomes shown in the dialog.
      if (code === null) {
        console.error(log);
      } else {
        console.warn(log);
      }
      setSubmitError(getErrorMessage(error));
      setIsRemoving(false);
    }
  }

  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onClose={onClose}
      className="m-auto w-full max-w-md rounded-2xl border border-line bg-card p-0 text-ink shadow-popover backdrop:bg-hero/60"
    >
      <div className="space-y-5 p-6">
        <div>
          <h2 id={titleId} className="font-serif text-2xl">
            Remove {tool.name}?
          </h2>
          <p id={descriptionId} className="mt-2 text-sm text-ink-subtle">
            {asAdmin
              ? "The owner and neighbors will no longer see this listing."
              : "Neighbors will no longer see this tool."}{" "}
            Any pending requests for it will be cancelled.
          </p>
        </div>
        {submitError !== null && (
          <p
            role="alert"
            className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container"
          >
            {submitError}
          </p>
        )}
        <div className="flex justify-end gap-3">
          {/* Cancel first and focused by default: the safe choice is the easy one. */}
          <button
            type="button"
            autoFocus
            onClick={() => dialogRef.current?.close()}
            className="focus-ring rounded-full border border-line px-5 py-2 text-sm font-medium transition-colors hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleRemove}
            aria-disabled={isRemoving || undefined}
            className="focus-ring rounded-full bg-error px-5 py-2 text-sm font-semibold text-white transition hover:opacity-90 aria-disabled:cursor-wait aria-disabled:opacity-70"
          >
            {isRemoving ? "Removing…" : "Remove listing"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
