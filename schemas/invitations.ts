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
    // A parent is invited for one child, who must be a student of the school.
    z.object({
      role: z.literal("parent"),
      email,
      student_id: id("Student"),
      relationship: z.enum(["mother", "father", "guardian"], {
        error: "Relationship must be mother, father or guardian",
      }),
    }),
  ],
  { error: "Role must be school_admin, teacher or parent" },
);

export const acceptInvitationSchema = z.object({ code: text("Code", 30) });
