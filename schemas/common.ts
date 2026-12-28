import { z } from "zod";

// Rules shared by the other schemas.

export const text = (label: string, max: number) =>
  z
    .string(`${label} is required`)
    .trim()
    .min(1, `${label} can't be empty`)
    .max(max, `${label} must be at most ${max} characters`)
    // PostgreSQL text can't contain null characters.
    .refine((value) => !value.includes("\0"), {
      error: `${label} contains invalid characters`,
    });

export const id = (label: string) =>
  z
    .int(`${label} must be a whole number`)
    .min(1, `${label} is not valid`)
    // The largest PostgreSQL INTEGER.
    .max(2147483647, `${label} is not valid`);

export const status = z.enum(["draft", "active", "retired"], {
  error: "Status must be draft, active or retired",
});

// The position in lists: the lowest number comes first.
export const sortOrder = z
  .int("Sort order must be a whole number")
  .min(0, "Sort order can't be negative")
  .max(1000, "Sort order must be at most 1000")
  .default(0);
