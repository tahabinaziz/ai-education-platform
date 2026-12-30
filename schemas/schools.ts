import { z } from "zod";
import { id, text } from "./common.js";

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
  // The one curriculum the school teaches.
  curriculum_id: id("Curriculum"),
});

export const addMemberSchema = z.object({
  user_id: id("User"),
  role: z.enum(["teacher", "school_admin"], {
    error: "Role must be teacher or school_admin",
  }),
});

// Required here, so an update can't turn an active school back to pending by accident.
export const updateSchoolSchema = createSchoolSchema.extend({ status });
