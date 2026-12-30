import { z } from "zod";
import { sortOrder, status, text } from "./common.js";

// The maximum lengths match the curricula, curriculum_versions and grades tables in db/schema.sql.
export const createCurriculumSchema = z.object({
  code: text("Code", 30).toUpperCase(),
  name: text("Name", 100),
  education_system: text("Education system", 100).optional(),
});

export const createGradeSchema = z.object({
  code: text("Code", 30).toUpperCase(),
  name: text("Name", 50),
  sort_order: sortOrder,
});

// The position is required here, so an update can't move a grade to the top by accident.
export const updateGradeSchema = createGradeSchema.extend({ sort_order: sortOrder.unwrap() });

export const createVersionSchema = z
  .object({
    label: text("Label", 50),
    valid_from: z.iso.date("Valid from must be a date such as 2027-01-01"),
    // Leave it out if the version has no end date yet.
    valid_to: z.iso.date("Valid to must be a date such as 2029-12-31").optional(),
    status: status.default("draft"),
  })
  .refine((version) => !version.valid_to || version.valid_to > version.valid_from, {
    error: "Valid to must be after valid from",
    path: ["valid_to"],
  });

// The status is required here, so an update can't turn an active version into a draft by accident.
export const updateVersionSchema = createVersionSchema.safeExtend({ status });

export type CreateCurriculumInput = z.infer<typeof createCurriculumSchema>;
