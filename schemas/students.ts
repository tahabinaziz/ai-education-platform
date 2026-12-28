import { z } from "zod";
import { id, text } from "./common.js";

export const studentSchema = z.object({
  full_name: text("Name", 80),
  birth_year: z
    .int("Birth year must be a whole number")
    .min(1950, "Birth year is not valid")
    .refine((year) => year <= new Date().getFullYear(), { error: "Birth year is not valid" })
    .optional(),
  grade_id: id("Grade"),
  // Only for a student whose school isn't on the platform.
  school_name: text("School name", 150).optional(),
});

export const createStudentSchema = studentSchema.extend({
  school_id: id("School").optional(),
  student_number: text("Student number", 50).optional(),
});

export const enrollInSchoolSchema = z.object({
  student_id: id("Student"),
  // The school's own number for the student.
  student_number: text("Student number", 50).optional(),
});

export const enrollInClassSchema = z.object({ student_id: id("Student") });

export const claimSchema = z.object({
  code: text("Code", 30),
  relationship: z.enum(["mother", "father", "guardian"], {
    error: "Relationship must be mother, father or guardian",
  }),
});
