import { SIGNATURE_MAX_AGE_MS } from "./constants";

// HMAC-SHA256 over `${timestamp}.${rawBody}`, shared by both directions of the
// n8n integration. Signing the timestamp lets the receiver reject replays
// without storing every signature it has seen.

const TIMESTAMP_PATTERN = /^\d{1,16}$/;
const SIGNATURE_PATTERN = /^[a-f0-9]{64}$/;

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function signPayload(
  secret: string,
  timestamp: string,
  body: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${body}`));
  return toHex(signature);
}

// Looks at every character regardless of where the first difference is, so
// response time does not reveal how much of a forged signature was right.
export function constantTimeEqual(a: string, b: string): boolean {
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index++) {
    difference |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  }
  return difference === 0;
}

type VerifyInput = {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  body: string;
  nowMs: number;
};

// Returns a plain boolean on purpose: callers answer every failure with the
// same 401, so nothing tells an attacker which check failed.
export async function verifySignature({
  secret,
  timestamp,
  signature,
  body,
  nowMs,
}: VerifyInput): Promise<boolean> {
  if (
    timestamp === null ||
    signature === null ||
    !TIMESTAMP_PATTERN.test(timestamp) ||
    !SIGNATURE_PATTERN.test(signature)
  ) {
    return false;
  }
  // Both directions count: a far-future timestamp would otherwise stay valid
  // long after it was captured.
  if (Math.abs(nowMs - Number(timestamp)) > SIGNATURE_MAX_AGE_MS) {
    return false;
  }
  const expected = await signPayload(secret, timestamp, body);
  return constantTimeEqual(expected, signature);
}
