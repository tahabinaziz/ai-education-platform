import { z } from "zod";
import { text } from "./common.js";

function isTimezone(value: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const status = z.enum(["pending", "active", "suspended"], {
  error: "Status must be pending, active or suspended",
});

export const createSchoolSchema = z.object({
  name: text("Name", 150),
  country_code: z
    .string("Country code is required")
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Country code must be 2 letters, such as DE"),
  timezone: text("Timezone", 50).refine(isTimezone, {
    error: "Timezone must be a name such as Europe/Berlin",
  }),
  status: status.default("pending"),
});

// Required here, so an update can't turn an active school back to pending by accident.
export const updateSchoolSchema = createSchoolSchema.extend({ status });
