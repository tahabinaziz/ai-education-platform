import { z } from "zod";
import { id, text } from "./common.js";

const email = z
  .string("Email is required")
  .trim()
  .toLowerCase()
  .max(255, "Email must be at most 255 characters")
  .pipe(z.email("A valid email is required"));

export const createInvitationSchema = z.discriminatedUnion(
  "role",
  [
    z.object({ role: z.enum(["school_admin", "teacher"]), email }),
    // A parent can be invited for one child, who must be a student of the school.
    // Without a child, the school assigns the children after the parent joined.
    z
      .object({
        role: z.literal("parent"),
        email,
        student_id: id("Student").optional(),
        relationship: z
          .enum(["mother", "father", "guardian"], {
            error: "Relationship must be mother, father or guardian",
          })
          .optional(),
      })
      .refine((input) => (input.student_id === undefined) === (input.relationship === undefined), {
        error: "Send both the student and the relationship, or neither",
      }),
  ],
  { error: "Role must be school_admin, teacher or parent" },
);

// The same, with the school in the body. A school admin with one school doesn't need to send it.
export const createSchoolInvitationSchema = createInvitationSchema.and(
  z.object({ school_id: id("School").optional() }),
);

export const acceptInvitationSchema = z.object({ code: text("Code", 30) });
