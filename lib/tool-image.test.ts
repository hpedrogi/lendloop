import { afterEach, describe, expect, it, vi } from "vitest";
import { TOOL_IMAGE_MAX_DIMENSION, TOOL_IMAGE_SOURCE_MAX_BYTES } from "@/convex/lib/constants";
import { checkImageFile, fitWithin, uploadToolImage } from "./tool-image";

function fakeFile(type: string, size = 10) {
  return new File([new Uint8Array(size)], "photo", { type });
}

describe("checkImageFile", () => {
  it.each(["image/jpeg", "image/png", "image/webp"])("accepts %s", (type) => {
    expect(checkImageFile(fakeFile(type))).toBeNull();
  });

  it.each(["image/gif", "image/heic", "application/pdf", ""])("rejects the type %j", (type) => {
    expect(checkImageFile(fakeFile(type))).toMatch(/JPEG, PNG or WebP/);
  });

  it("rejects a file over the source size limit", () => {
    expect(checkImageFile(fakeFile("image/jpeg", TOOL_IMAGE_SOURCE_MAX_BYTES + 1))).toMatch(
      /too large/,
    );
  });
});

describe("fitWithin", () => {
  it("keeps an image that already fits", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("scales a landscape photo down to the maximum width, keeping its ratio", () => {
    expect(fitWithin(4000, 3000)).toEqual({
      width: TOOL_IMAGE_MAX_DIMENSION,
      height: TOOL_IMAGE_MAX_DIMENSION * 0.75,
    });
  });

  it("scales a portrait photo down to the maximum height", () => {
    expect(fitWithin(3000, 4000)).toEqual({
      width: TOOL_IMAGE_MAX_DIMENSION * 0.75,
      height: TOOL_IMAGE_MAX_DIMENSION,
    });
  });
});

describe("uploadToolImage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts the photo to the upload URL and returns its storage id", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ storageId: "storage_1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const blob = new Blob(["photo"], { type: "image/jpeg" });

    const storageId = await uploadToolImage("https://upload.test/url", blob);

    expect(storageId).toBe("storage_1");
    expect(fetchMock).toHaveBeenCalledWith("https://upload.test/url", {
      method: "POST",
      headers: { "Content-Type": "image/jpeg" },
      body: blob,
    });
  });

  it("throws when the upload fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 500 })));

    await expect(uploadToolImage("https://upload.test/url", new Blob(["x"]))).rejects.toThrow(
      /upload_failed/,
    );
  });

  it("throws when the response carries no storage id", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 })),
    );

    await expect(uploadToolImage("https://upload.test/url", new Blob(["x"]))).rejects.toThrow(
      /upload_failed/,
    );
  });
});
