import { createHash, randomInt } from "node:crypto";

// No 0/O or 1/I/L, because they are easy to mix up when typing.
const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

// A random code such as K7QM-4XWP-9TRB.
export function createClaimCode() {
  const code = Array.from({ length: 12 }, () => letters[randomInt(letters.length)]).join("");
  return code.replace(/(.{4})(?=.)/g, "$1-");
}

// Only the hash is saved. Spaces, dashes and lower case don't matter.
export function hashClaimCode(code: string) {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return createHash("sha256").update(clean).digest("hex");
}
