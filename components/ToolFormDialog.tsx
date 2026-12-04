"use client";

import { useMutation } from "convex/react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import {
  TOOL_CATEGORIES,
  TOOL_CATEGORY_LABELS,
  TOOL_CONDITIONS,
  TOOL_CONDITION_LABELS,
  TOOL_DESCRIPTION_MAX_LENGTH,
  TOOL_NAME_MAX_LENGTH,
} from "@/convex/lib/constants";
import type { Id } from "@/convex/_generated/dataModel";
import { getErrorCode, getErrorMessage } from "@/lib/errors";
import { FIELD_CLASS, LABEL_CLASS } from "@/lib/form-styles";
import {
  EMPTY_TOOL_FORM,
  toolFormSchema,
  toolImagesSchema,
  type ToolFormInput,
  type ToolFormValues,
} from "@/lib/tool-form-schema";
import { uploadToolImage, type ToolImageDraft } from "@/lib/tool-image";
import type { MyListing } from "./MyListings";
import { ToolImagePicker } from "./ToolImagePicker";

type ToolFormDialogProps = {
  /** The listing to edit; omitted when listing a new tool. */
  tool?: MyListing;
  onClose: () => void;
  onSaved: (toolName: string) => void;
};

type FieldErrors = Partial<Record<keyof ToolFormInput | "images", string>>;

const UPLOAD_ERROR_MESSAGE = "We couldn't upload your photos. Check your connection and try again.";

function toDrafts(tool: MyListing | undefined): ToolImageDraft[] {
  return (tool?.images ?? []).map(({ storageId, url }) => ({
    kind: "stored",
    key: storageId,
    storageId,
    url,
  }));
}

function pickFormValues(tool: MyListing | undefined): ToolFormValues {
  if (tool === undefined) {
    return EMPTY_TOOL_FORM;
  }
  const { name, category, condition, description } = tool;
  return { name, category, condition, description };
}

export function ToolFormDialog({ tool, onClose, onSaved }: ToolFormDialogProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const createTool = useMutation(api.tools.createTool);
  const updateTool = useMutation(api.tools.updateTool);
  const generateImageUploadUrl = useMutation(api.tools.generateImageUploadUrl);
  const [values, setValues] = useState<ToolFormValues>(() => pickFormValues(tool));
  const [images, setImages] = useState<ToolImageDraft[]>(() => toDrafts(tool));
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // showModal gives focus trapping, Escape to close and an inert background.
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  function updateField(field: keyof ToolFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    const parsed = toolFormSchema.safeParse(values);
    const parsedImages = toolImagesSchema.safeParse(images);
    if (!parsed.success || !parsedImages.success) {
      const errors: FieldErrors = {};
      for (const issue of parsed.error?.issues ?? []) {
        const field = issue.path[0] as keyof ToolFormInput;
        errors[field] ??= issue.message;
      }
      errors.images = parsedImages.error?.issues[0]?.message;
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setIsSubmitting(true);

    let imageIds: Id<"_storage">[];
    try {
      imageIds = await uploadNewImages(images);
    } catch (error: unknown) {
      console.error(
        JSON.stringify({
          event: "tool_image_upload_failed",
          reason: error instanceof Error ? error.message : "unknown",
        }),
      );
      setSubmitError(UPLOAD_ERROR_MESSAGE);
      setIsSubmitting(false);
      return;
    }

    try {
      if (tool === undefined) {
        await createTool({ ...parsed.data, imageIds });
      } else {
        await updateTool({ toolId: tool._id, ...parsed.data, imageIds });
      }
      onSaved(parsed.data.name);
    } catch (error: unknown) {
      const code = getErrorCode(error);
      const log = JSON.stringify({ event: "tool_save_failed", code });
      // Known codes are shown in the dialog; only unexpected failures are errors.
      if (code === null) {
        console.error(log);
      } else {
        console.warn(log);
      }
      setSubmitError(getErrorMessage(error));
      setIsSubmitting(false);
    }
  }

  // Photos already on the listing keep their id; new ones are uploaded now, in
  // parallel, and the result keeps the order the owner arranged.
  async function uploadNewImages(drafts: ToolImageDraft[]): Promise<Id<"_storage">[]> {
    return Promise.all(
      drafts.map(async (draft) =>
        draft.kind === "stored"
          ? draft.storageId
          : uploadToolImage(await generateImageUploadUrl(), draft.blob),
      ),
    );
  }

  const titleId = `${id}-title`;
  const title = tool === undefined ? "Add a tool" : `Edit ${tool.name}`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-card p-0 text-ink shadow-popover backdrop:bg-hero/60"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5 p-6">
        <div>
          <p className="font-mono text-xs text-primary uppercase">My listings</p>
          <h2 id={titleId} className="mt-1 font-serif text-2xl">
            {title}
          </h2>
        </div>

        <Field id={`${id}-name`} label="Name" error={fieldErrors.name}>
          {(props) => (
            <input
              {...props}
              type="text"
              value={values.name}
              maxLength={TOOL_NAME_MAX_LENGTH}
              onChange={(event) => updateField("name", event.target.value)}
              className={FIELD_CLASS}
            />
          )}
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id={`${id}-category`} label="Category" error={fieldErrors.category}>
            {(props) => (
              <select
                {...props}
                value={values.category}
                onChange={(event) => updateField("category", event.target.value)}
                className={FIELD_CLASS}
              >
                <option value="">Select…</option>
                {TOOL_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {TOOL_CATEGORY_LABELS[category]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field id={`${id}-condition`} label="Condition" error={fieldErrors.condition}>
            {(props) => (
              <select
                {...props}
                value={values.condition}
                onChange={(event) => updateField("condition", event.target.value)}
                className={FIELD_CLASS}
              >
                <option value="">Select…</option>
                {TOOL_CONDITIONS.map((condition) => (
                  <option key={condition} value={condition}>
                    {TOOL_CONDITION_LABELS[condition]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>

        <Field id={`${id}-description`} label="Description" error={fieldErrors.description}>
          {(props) => (
            <textarea
              {...props}
              value={values.description}
              rows={3}
              maxLength={TOOL_DESCRIPTION_MAX_LENGTH}
              onChange={(event) => updateField("description", event.target.value)}
              className={`${FIELD_CLASS} h-auto py-2`}
            />
          )}
        </Field>

        <ToolImagePicker images={images} onChange={setImages} error={fieldErrors.images} />

        {submitError !== null && (
          <p
            role="alert"
            className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container"
          >
            {submitError}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="focus-ring rounded-full border border-line px-5 py-2 text-sm font-medium transition-colors hover:bg-muted"
          >
            Cancel
          </button>
          {/* aria-disabled instead of disabled: a disabled button drops focus. */}
          <button
            type="submit"
            aria-disabled={isSubmitting || undefined}
            className="focus-ring rounded-full bg-primary px-5 py-2 text-sm font-semibold text-on-primary transition hover:bg-primary-hover aria-disabled:cursor-wait aria-disabled:opacity-70"
          >
            {isSubmitting ? "Saving…" : tool === undefined ? "List tool" : "Save changes"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

type FieldControlProps = {
  id: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
};

// Wires a label and an error message to any control, so screen readers read
// the error together with the field it belongs to.
function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error: string | undefined;
  children: (props: FieldControlProps) => React.ReactNode;
}) {
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>
        {label}
      </label>
      {children({
        id,
        "aria-invalid": error !== undefined || undefined,
        "aria-describedby": error !== undefined ? errorId : undefined,
      })}
      {error !== undefined && (
        <p id={errorId} className="mt-1 text-xs text-error">
          {error}
        </p>
      )}
    </div>
  );
}
