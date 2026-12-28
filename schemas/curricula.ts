import { z } from "zod";
import { sortOrder, text } from "./common.js";

// The maximum lengths match the curricula and grades tables in db/schema.sql.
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

export type CreateCurriculumInput = z.infer<typeof createCurriculumSchema>;
