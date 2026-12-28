import { z } from "zod";
import { id, sortOrder, text } from "./common.js";

const language = z
  .string("Language must be text")
  .trim()
  .toLowerCase()
  .regex(/^[a-z]{2}$/, "Language must be 2 letters, such as en");

const status = z.enum(["draft", "active", "retired"], {
  error: "Status must be draft, active or retired",
});

export const createSyllabusSchema = z.object({
  curriculum_version_id: id("Curriculum version"),
  grade_id: id("Grade"),
  subject_id: id("Subject"),
  // The exam board's own code for the subject, such as 0580.
  subject_code: text("Subject code", 30).optional(),
  language: language.default("en"),
  status: status.default("draft"),
});

// Required here, so an update can't turn an active syllabus back into a draft by accident.
export const updateSyllabusSchema = createSyllabusSchema.extend({ language, status });

export const createUnitSchema = z.object({
  kind: z.enum(["chapter", "topic", "subtopic"], {
    error: "Kind must be chapter, topic or subtopic",
  }),
  title: text("Title", 200),
  // The unit this one is inside. Leave it out for a chapter.
  parent_unit_id: id("Parent unit").optional(),
  sort_order: sortOrder,
});
