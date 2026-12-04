import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  TOOL_IMAGE_MAX_BYTES,
  TOOL_IMAGE_TYPES,
  TOOL_IMAGES_MAX,
  TOOL_IMAGES_MIN,
  type ErrorCode,
} from "./constants";

function rejectImages(): never {
  throw new ConvexError({ code: "INVALID_IMAGE" satisfies ErrorCode });
}

// Size and type are read from the stored file, not from anything the client
// claims, because the upload URL accepts any bytes. Storage ids only ever
// reach their owner (catalogs expose URLs), so an id that exists here was
// uploaded by the caller or is already on one of their listings.
export async function validateToolImages(
  ctx: Pick<QueryCtx, "db">,
  imageIds: Id<"_storage">[],
): Promise<void> {
  if (
    imageIds.length < TOOL_IMAGES_MIN ||
    imageIds.length > TOOL_IMAGES_MAX ||
    new Set(imageIds).size !== imageIds.length
  ) {
    rejectImages();
  }
  const allowedTypes: readonly string[] = TOOL_IMAGE_TYPES;
  for (const imageId of imageIds) {
    const file = await ctx.db.system.get("_storage", imageId);
    if (
      file === null ||
      file.size > TOOL_IMAGE_MAX_BYTES ||
      file.contentType === undefined ||
      !allowedTypes.includes(file.contentType)
    ) {
      rejectImages();
    }
  }
}

// Runs in the same mutation as the patch, so a listing never points at a
// deleted file and a rejected edit deletes nothing.
export async function deleteDroppedImages(
  ctx: Pick<MutationCtx, "storage">,
  previous: Id<"_storage">[],
  next: Id<"_storage">[],
): Promise<void> {
  for (const imageId of previous) {
    if (!next.includes(imageId)) {
      await ctx.storage.delete(imageId);
    }
  }
}

export async function getCoverUrl(
  ctx: Pick<QueryCtx, "storage">,
  tool: Doc<"tools">,
): Promise<string | null> {
  const [cover] = tool.imageIds;
  return cover === undefined ? null : await ctx.storage.getUrl(cover);
}

// Every photo in order; a file missing from storage is skipped rather than
// sent as a broken URL.
export async function getImageUrls(
  ctx: Pick<QueryCtx, "storage">,
  tool: Doc<"tools">,
): Promise<string[]> {
  const urls = await Promise.all(tool.imageIds.map((imageId) => ctx.storage.getUrl(imageId)));
  return urls.filter((url) => url !== null);
}
