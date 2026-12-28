import type { Response } from "express";
import { flattenError, ZodError } from "zod";

// Sends the right reply for an error caught in a route.
// duplicate: the message when a value must be unique but is already used.
// inUse: the message when other data still needs the row being deleted.
export function sendError(
  res: Response,
  error: unknown,
  messages: { duplicate?: string; inUse?: string } = {},
) {
  if (error instanceof ZodError) {
    return res.status(400).json({
      error: "Invalid input",
      fields: flattenError(error).fieldErrors,
    });
  }

  // PostgreSQL error codes: 23505 is a duplicate, 23503 is a broken link.
  const code = (error as { code?: string }).code;
  if (code === "23505" && messages.duplicate) {
    return res.status(400).json({ error: messages.duplicate });
  }
  if (code === "23503" && messages.inUse) {
    return res.status(400).json({ error: messages.inUse });
  }

  console.error("Request failed:", error);
  return res.status(500).json({ error: "Internal server error" });
}
