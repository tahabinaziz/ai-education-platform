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

// With a school_id, the student number in that school is saved too. Left out, one is created.
export const updateStudentSchema = studentSchema.extend({
  school_id: id("School").optional(),
  student_number: text("Student number", 50).optional(),
});

export const createStudentSchema = studentSchema.extend({
  // A school admin with one school doesn't need to send it.
  school_id: id("School").optional(),
  student_number: text("Student number", 50).optional(),
  // The admin confirms that there is permission to keep the child's data.
  consent_confirmed: z.literal(true, { error: "Consent must be confirmed" }),
  // The version of the privacy policy the permission is for.
  policy_version: text("Policy version", 20),
});

export const enrollInSchoolSchema = z.object({
  student_id: id("Student"),
  // The school's own number for the student. Left out, one is created.
  student_number: text("Student number", 50).optional(),
});

export const enrollInClassSchema = z.object({ student_id: id("Student") });

export const claimSchema = z.object({
  code: text("Code", 30),
  relationship: z.enum(["mother", "father", "guardian"], {
    error: "Relationship must be mother, father or guardian",
  }),
});

export const updateParentSchema = claimSchema.pick({ relationship: true });

export const assignChildSchema = updateParentSchema.extend({ student_id: id("Student") });
