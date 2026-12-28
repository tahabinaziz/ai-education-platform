import express, { type Response } from "express";
import { flattenError, ZodError } from "zod";
import authentication from "../middleware/authentication.js";
import { InvitationError, registerWithInvitation } from "../models/invitations.js";
import { getUser, registerUser, resetPassword } from "../models/users.js";
import {
  forgetPasswordSchema,
  registerSchema,
  registerWithCodeSchema,
  resetPasswordSchema,
} from "../schemas/auth.js";
import type { CustomRequest } from "../types/interface.js";
import { hashClaimCode } from "../utility/claimCode.js";
import { createResetToken, getResetTokenUser } from "../utility/resetToken.js";

const router = express.Router();

// Public routes: no login needed.

// Teachers and parents can sign up on their own. With an invitation code, the
// role comes from the invitation, and the new user joins the school at once.
router.post("/registration", async (req, res) => {
  try {
    if (req.body?.code !== undefined) {
      const { name, email, password, code } = registerWithCodeSchema.parse(req.body);

      const existing = await getUser(email);
      if (existing.length > 0) {
        return res.status(409).json({
          error: "User already exists. Log in and accept the invitation instead",
        });
      }

      const joined = await registerWithInvitation(name ?? "", email, password, hashClaimCode(code));
      return res.status(201).json({ message: "New user has been created!", ...joined });
    }

    const { name, email, password, platform_role } = registerSchema.parse(req.body);

    const existing = await getUser(email);
    if (existing.length > 0) {
      return res.status(409).json({ error: "User already exists" });
    }

    await registerUser(name ?? "", email, password, platform_role);
    return res.status(201).json({ message: "New user has been created!" });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        error: "Invalid input",
        fields: flattenError(error).fieldErrors,
      });
    }
    if (error instanceof InvitationError) {
      return res.status(400).json({ error: error.message });
    }
    console.error("Registration failed:", error);
    return res.status(500).json({ error: "Could not create the user" });
  }
});

router.post("/login", authentication, (req: CustomRequest, res: Response) => {
  return res
    .cookie("access_token", req.access_token, {
      httpOnly: true,
      secure: true, // browsers require this when sameSite is "none"
      sameSite: "none",
    })
    .status(200)
    .json({
      message: "Logged in successfully 😊 👌",
      user: {
        id: req.user?.id,
        email: req.user?.email,
        name: req.user?.full_name,
        role: req.user?.platform_role,
      },
      access_token: req.access_token,
    });
});

router.post("/logout", (req, res) => {
  return res
    // Must match the options in /login, or the browser keeps the cookie.
    .clearCookie("access_token", {
      httpOnly: true,
      secure: true,
      sameSite: "none",
    })
    .status(200)
    .json({ message: "Successfully logged out 😏 🍀" });
});

// Step 1: the user asks for a reset link.
router.post("/forget_password", async (req, res) => {
  try {
    const { email } = forgetPasswordSchema.parse(req.body);
    const [user] = await getUser(email);

    if (user) {
      const token = createResetToken(user.id, user.password);
      const frontend = process.env.CORS_ORIGIN || "http://localhost:3000";
      const link = `${frontend}/reset-password?token=${token}`;
      // TODO: email this link to the user. Never log it in production.
      if (process.env.NODE_ENV === "production") {
        console.error("Password reset email not sent: no email service set up");
      } else {
        console.log(`Password reset link for ${email}: ${link}`);
      }
    }

    // Same reply either way, so nobody can check which emails are registered.
    return res.status(200).json({
      message: "If that email is registered, a reset link has been sent.",
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        error: "Invalid input",
        fields: flattenError(error).fieldErrors,
      });
    }
    console.error("Forget password failed:", error);
    return res.status(500).json({ error: "Could not request a reset" });
  }
});

// Step 2: the user sends the token from the link with a new password.
router.post("/reset_password", async (req, res) => {
  try {
    const { token, newPassword } = resetPasswordSchema.parse(req.body);
    const user = await getResetTokenUser(token);
    if (!user) {
      return res
        .status(400)
        .json({ error: "This reset link is invalid or has expired" });
    }

    await resetPassword(user.email, newPassword);
    return res.status(200).json({ message: "Password reset successfully" });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        error: "Invalid input",
        fields: flattenError(error).fieldErrors,
      });
    }
    console.error("Reset password failed:", error);
    return res.status(500).json({ error: "Could not reset the password" });
  }
});

export default router;
