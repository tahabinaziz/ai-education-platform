import express, { type Response } from "express";
import { getMySchools } from "../models/members.js";
import { changePassword, deleteUser, getAllUsers, getUserStatus, updateUser } from "../models/users.js";
import { changePasswordSchema, updateUserSchema } from "../schemas/users.js";
import type { CustomRequest } from "../types/interface.js";
import { sendError } from "../utility/sendError.js";

const router = express.Router();

// routes/api.ts checks the login before every route in this file,
// so req.user and req.platform_role are always set here.

// The logged-in user, with any role, and the schools they work at.
router.get("/me", async (req: CustomRequest, res: Response) => {
  try {
    const schools = await getMySchools(req.user!.id);
    return res.json({ user: req.user, schools });
  } catch (error) {
    return sendError(res, error);
  }
});

// The logged-in user, with any role, changes their own password.
router.put("/me/password", async (req: CustomRequest, res: Response) => {
  try {
    const { current_password, new_password } = changePasswordSchema.parse(req.body);
    if (current_password === new_password) {
      return res.status(400).json({ error: "The new password must be different from the current one" });
    }
    const changed = await changePassword(req.user!.id, current_password, new_password);
    if (!changed) {
      return res.status(400).json({ error: "Your current password is wrong" });
    }
    return res.json({ message: "Password changed" });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only.
router.get("/users", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const users = await getAllUsers();
    return res.json({ users });
  } catch (error) {
    console.error("Error fetching users:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// Admins only. Changes the name, status and password. The user is logged out at once if it isn't active.
router.put("/users/:id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }
  // So there is always an admin who can log in.
  if (req.params.id === String(req.user!.id)) {
    return res.status(400).json({ error: "You can't change your own account" });
  }

  try {
    const input = updateUserSchema.parse(req.body);
    const user = await updateUser(String(req.params.id), input);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }
    return res.json({ user });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only. Deletes the account for good, unless the user still has classes or consents. A parent's children stay.
router.delete("/users/:id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }
  if (req.params.id === String(req.user!.id)) {
    return res.status(400).json({ error: "You can't delete your own account" });
  }

  try {
    if (!(await getUserStatus(String(req.params.id)))) {
      return res.status(404).json({ error: "User not found" });
    }
    const deleted = await deleteUser(String(req.params.id));
    if (!deleted) {
      return res.status(400).json({ error: "This user still has classes or consents, so the account can't be deleted" });
    }
    return res.json({ message: "User deleted" });
  } catch (error) {
    return sendError(res, error);
  }
});

export default router;
