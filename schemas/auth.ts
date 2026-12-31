import { z } from "zod";
import { text } from "./common.js";

const email = z
  .string("Email is required")
  .trim()
  .toLowerCase()
  .max(255, "Email must be at most 255 characters")
  .pipe(z.email("A valid email is required"));

export const newPassword = z
  .string("Password is required")
  .min(8, "Password must be at least 8 characters")
  // bcrypt ignores everything after 72 bytes.
  .refine((value) => Buffer.byteLength(value) <= 72, {
    error: "Password is too long (maximum 72 bytes)",
  });

// Unknown fields (such as status) are dropped, so clients can't set them.
export const registerSchema = z.object({
  email,
  password: newPassword,
  name: z
    .string("Name must be text")
    .trim()
    .min(1, "Name can't be empty")
    .max(80, "Name must be at most 80 characters")
    // PostgreSQL text can't contain null characters.
    .refine((value) => !value.includes("\0"), {
      error: "Name contains invalid characters",
    })
    .optional(),
  // Students don't sign up: school admins add them. A school admin signs up with
  // an invitation code instead (see below).
  // Never add "platform_admin" here: anyone can register with any role in this list.
  platform_role: z.enum(["teacher", "parent"], {
    error: "Role must be teacher or parent",
  }),
});

// Sign-up with an invitation code. The role comes from the invitation, so it isn't sent.
export const registerWithCodeSchema = registerSchema
  .omit({ platform_role: true })
  .extend({ code: text("Code", 30) });

// Only checks that a password was sent: its rules apply at registration.
export const loginSchema = z.object({
  email,
  password: z.string("Password is required").min(1, "Password is required"),
});

export const forgetPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({
  token: z.string("Token is required").min(1, "Token is required"),
  newPassword,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
