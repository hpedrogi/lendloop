"use client";

import Image from "next/image";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type Dispatch,
  type SetStateAction,
} from "react";
import { TOOL_IMAGE_TYPES, TOOL_IMAGES_MAX } from "@/convex/lib/constants";
import { LABEL_CLASS } from "@/lib/form-styles";
import { checkImageFile, prepareToolImage, type ToolImageDraft } from "@/lib/tool-image";

type ToolImagePickerProps = {
  images: ToolImageDraft[];
  onChange: Dispatch<SetStateAction<ToolImageDraft[]>>;
  /** Form-level error, such as a missing photo on submit. */
  error?: string;
};

const UNREADABLE_PHOTO = "We couldn't read one of those photos. Try another one.";

export function ToolImagePicker({ images, onChange, error }: ToolImagePickerProps) {
  const id = useId();
  const [pickError, setPickError] = useState<string | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  // Every preview URL created here, so they are all released on unmount.
  const previewUrls = useRef(new Set<string>());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  async function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    // Cleared so picking the same file again still fires a change.
    input.value = "";
    if (files.length === 0) {
      return;
    }

    const freeSlots = TOOL_IMAGES_MAX - images.length;
    let message = files.length > freeSlots ? `You can add up to ${TOOL_IMAGES_MAX} photos.` : null;
    setIsPreparing(true);
    const added: ToolImageDraft[] = [];
    for (const file of files.slice(0, freeSlots)) {
      const problem = checkImageFile(file);
      if (problem !== null) {
        message ??= problem;
        continue;
      }
      try {
        const blob = await prepareToolImage(file);
        const previewUrl = URL.createObjectURL(blob);
        previewUrls.current.add(previewUrl);
        added.push({ kind: "new", key: crypto.randomUUID(), blob, previewUrl });
      } catch (prepareError: unknown) {
        console.warn(
          JSON.stringify({
            event: "tool_image_prepare_failed",
            reason: prepareError instanceof Error ? prepareError.message : "unknown",
          }),
        );
        message ??= UNREADABLE_PHOTO;
      }
    }
    setIsPreparing(false);
    setPickError(message);
    onChange((current) => [...current, ...added].slice(0, TOOL_IMAGES_MAX));
  }

  function removeImage(key: string) {
    const image = images.find((candidate) => candidate.key === key);
    if (image?.kind === "new") {
      URL.revokeObjectURL(image.previewUrl);
      previewUrls.current.delete(image.previewUrl);
    }
    setPickError(null);
    onChange((current) => current.filter((candidate) => candidate.key !== key));
  }

  function makeCover(key: string) {
    onChange((current) => {
      const chosen = current.find((candidate) => candidate.key === key);
      return chosen === undefined
        ? current
        : [chosen, ...current.filter((candidate) => candidate.key !== key)];
    });
  }

  const inputId = `${id}-photos`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const isFull = images.length >= TOOL_IMAGES_MAX;
  const shownError = pickError ?? error;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={inputId} className={LABEL_CLASS}>
          Photos
        </label>
        <span className="text-xs text-ink-subtle">
          {images.length} of {TOOL_IMAGES_MAX}
        </span>
      </div>

      <ul aria-label="Photo slots" className="grid grid-cols-[4fr_3fr_3fr] grid-rows-2 gap-3">
        {Array.from({ length: TOOL_IMAGES_MAX }, (_, index) => {
          const image = images[index];
          const isCover = index === 0;
          return (
            <li
              key={image?.key ?? `empty-${index}`}
              className={isCover ? "row-span-2" : "aspect-square"}
            >
              {image === undefined ? (
                <EmptySlot
                  isCover={isCover}
                  disabled={isPreparing}
                  onClick={() => inputRef.current?.click()}
                />
              ) : (
                <FilledSlot
                  image={image}
                  position={index + 1}
                  onRemove={() => removeImage(image.key)}
                  onMakeCover={isCover ? undefined : () => makeCover(image.key)}
                />
              )}
            </li>
          );
        })}
      </ul>

      {/* The slots open this input; it stays in the DOM for the label and screen readers. */}
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={TOOL_IMAGE_TYPES.join(",")}
        multiple
        tabIndex={-1}
        disabled={isFull || isPreparing}
        onChange={handleFiles}
        aria-invalid={shownError ? true : undefined}
        aria-describedby={shownError ? `${hintId} ${errorId}` : hintId}
        className="sr-only"
      />
      <div aria-live="polite" className="text-xs text-ink-subtle">
        {isPreparing && <p className="mt-1">Preparing photos…</p>}
      </div>
      {shownError && (
        <p id={errorId} role="alert" className="mt-1 text-xs text-error">
          {shownError}
        </p>
      )}
    </div>
  );
}

const SLOT_CLASS = "relative h-full w-full overflow-hidden rounded-2xl bg-muted";

function EmptySlot({
  isCover,
  disabled,
  onClick,
}: {
  isCover: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-disabled={disabled || undefined}
      aria-label={isCover ? "Add cover photo" : "Add photo"}
      className={`${SLOT_CLASS} focus-ring flex flex-col items-center justify-center gap-2 border border-transparent text-ink-muted transition-colors hover:border-line-strong hover:bg-muted/70 aria-disabled:cursor-wait aria-disabled:opacity-60`}
    >
      <span className="flex size-10 items-center justify-center rounded-full bg-card text-ink">
        {isCover ? <CameraIcon /> : <GalleryAddIcon />}
      </span>
      {isCover && <span className="text-sm font-medium">Cover</span>}
    </button>
  );
}

function FilledSlot({
  image,
  position,
  onRemove,
  onMakeCover,
}: {
  image: ToolImageDraft;
  position: number;
  onRemove: () => void;
  /** Omitted on the cover itself. */
  onMakeCover?: () => void;
}) {
  const src = image.kind === "new" ? image.previewUrl : image.url;
  return (
    <div className={SLOT_CLASS}>
      {src !== null && (
        <Image
          src={src}
          alt={onMakeCover === undefined ? `Photo ${position} (cover)` : `Photo ${position}`}
          fill
          sizes="(min-width: 640px) 160px, 33vw"
          // Previews are local blob: URLs the optimizer cannot fetch.
          unoptimized
          className="object-cover"
        />
      )}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove photo ${position}`}
        className="focus-ring absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full bg-hero/75 text-white transition-colors hover:bg-hero"
      >
        <CloseIcon />
      </button>
      {onMakeCover === undefined ? (
        <span className="absolute bottom-1.5 left-1.5 rounded-full bg-hero/75 px-2.5 py-0.5 text-xs font-semibold text-white">
          Cover
        </span>
      ) : (
        <button
          type="button"
          onClick={onMakeCover}
          aria-label={`Make photo ${position} the cover`}
          title="Make cover"
          className="focus-ring absolute bottom-1.5 left-1.5 flex size-7 items-center justify-center rounded-full bg-hero/75 text-white transition-colors hover:bg-hero"
        >
          <StarIcon />
        </button>
      )}
    </div>
  );
}

const ICON_PROPS = {
  "aria-hidden": true,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function CameraIcon() {
  return (
    <svg {...ICON_PROPS} className="size-5">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

function GalleryAddIcon() {
  return (
    <svg {...ICON_PROPS} className="size-5">
      <path d="M16 5h6M19 2v6" />
      <path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5" />
      <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
      <circle cx="9" cy="9" r="2" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg {...ICON_PROPS} className="size-4">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

function StarIcon() {
  return (
    <svg {...ICON_PROPS} className="size-4">
      <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" />
    </svg>
  );
}
