import { describe, expect, it } from "vitest";
import { SIGNATURE_MAX_AGE_MS } from "./constants";
import { constantTimeEqual, signPayload, verifySignature } from "./hmac";

const SECRET = "test-secret";
const NOW_MS = 1_764_633_600_000;
const TIMESTAMP = String(NOW_MS);
const BODY = '{"hello":"world"}';

async function verify(overrides: Partial<Parameters<typeof verifySignature>[0]> = {}) {
  const signature = await signPayload(SECRET, TIMESTAMP, BODY);
  return verifySignature({
    secret: SECRET,
    timestamp: TIMESTAMP,
    signature,
    body: BODY,
    nowMs: NOW_MS,
    ...overrides,
  });
}

describe("signPayload", () => {
  it("matches a known HMAC-SHA256 of timestamp.body in lowercase hex", async () => {
    await expect(signPayload(SECRET, TIMESTAMP, BODY)).resolves.toBe(
      "1e3517cdccc5921d3264302b926d449bad43b5fb619ca8febb7c7a3cee9ef9e8",
    );
  });
});

describe("verifySignature", () => {
  it("accepts a signature made with the same secret, timestamp and body", async () => {
    await expect(verify()).resolves.toBe(true);
  });

  it("rejects a tampered body", async () => {
    await expect(verify({ body: '{"hello":"there"}' })).resolves.toBe(false);
  });

  it("rejects a signature made with another secret", async () => {
    const signature = await signPayload("other-secret", TIMESTAMP, BODY);

    await expect(verify({ signature })).resolves.toBe(false);
  });

  it("rejects a timestamp that does not match the signed one", async () => {
    await expect(verify({ timestamp: String(NOW_MS - 1) })).resolves.toBe(false);
  });

  it.each([
    ["older", NOW_MS + SIGNATURE_MAX_AGE_MS + 1],
    ["newer", NOW_MS - SIGNATURE_MAX_AGE_MS - 1],
  ])("rejects a request %s than the allowed window", async (_label, nowMs) => {
    await expect(verify({ nowMs })).resolves.toBe(false);
  });

  it("accepts a request right at the edge of the window", async () => {
    await expect(verify({ nowMs: NOW_MS + SIGNATURE_MAX_AGE_MS })).resolves.toBe(true);
  });

  it.each([
    { timestamp: null },
    { signature: null },
    { timestamp: "" },
    { timestamp: "yesterday" },
    { signature: "not-hex" },
    { signature: "ab" },
  ])("rejects missing or malformed input %o without throwing", async (overrides) => {
    await expect(verify(overrides)).resolves.toBe(false);
  });
});

describe("constantTimeEqual", () => {
  it.each([
    ["abc", "abc", true],
    ["abc", "abd", false],
    ["abc", "abcd", false],
    ["", "", true],
  ])("compares %s and %s as %s", (a, b, expected) => {
    expect(constantTimeEqual(a, b)).toBe(expected);
  });
});
