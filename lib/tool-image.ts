import type { Id } from "@/convex/_generated/dataModel";
import {
  TOOL_IMAGE_JPEG_QUALITY,
  TOOL_IMAGE_MAX_DIMENSION,
  TOOL_IMAGE_SOURCE_MAX_BYTES,
  TOOL_IMAGE_TYPES,
} from "@/convex/lib/constants";

// A photo in the listing form: either already on the listing, or picked in
// this session and not uploaded until the form is saved.
export type ToolImageDraft =
  | { kind: "stored"; key: string; storageId: Id<"_storage">; url: string | null }
  | { kind: "new"; key: string; blob: Blob; previewUrl: string };

const ALLOWED_TYPES: readonly string[] = TOOL_IMAGE_TYPES;
const BYTES_PER_MB = 1024 * 1024;

// Returns a message for the user, or null when the file can be used.
export function checkImageFile(file: File): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return "Use a JPEG, PNG or WebP photo.";
  }
  if (file.size > TOOL_IMAGE_SOURCE_MAX_BYTES) {
    return `That photo is too large. Pick one under ${TOOL_IMAGE_SOURCE_MAX_BYTES / BYTES_PER_MB} MB.`;
  }
  return null;
}

export function fitWithin(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, TOOL_IMAGE_MAX_DIMENSION / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

// Redrawing the photo on a canvas drops its EXIF block, which on phone photos
// holds the GPS position: in a neighborhood app that would reveal where the
// lender lives. It also shrinks the file so it fits the server limit.
export async function prepareToolImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context === null) {
    bitmap.close();
    throw new Error("canvas_unavailable");
  }
  // JPEG has no transparency; without a fill, transparent PNG areas turn black.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob === null ? reject(new Error("encode_failed")) : resolve(blob)),
      "image/jpeg",
      TOOL_IMAGE_JPEG_QUALITY,
    );
  });
}

export async function uploadToolImage(uploadUrl: string, blob: Blob): Promise<Id<"_storage">> {
  const response = await fetch(uploadUrl, {
    method: "POST",
    headers: { "Content-Type": blob.type },
    body: blob,
  });
  const body: unknown = response.ok ? await response.json() : null;
  if (
    typeof body !== "object" ||
    body === null ||
    !("storageId" in body) ||
    typeof body.storageId !== "string"
  ) {
    throw new Error("upload_failed");
  }
  return body.storageId as Id<"_storage">;
}
