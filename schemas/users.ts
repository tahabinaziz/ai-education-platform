import { z } from "zod";
import { newPassword } from "./auth.js";
import { text } from "./common.js";

// Only active users can log in. Without full_name or password, they stay the same.
// The email isn't here, because it is the login.
export const updateUserSchema = z.object({
  full_name: text("Name", 80).optional(),
  status: z.enum(["active", "inactive", "suspended"], {
    error: "Status must be active, inactive or suspended",
  }),
  password: newPassword.optional(),
});
