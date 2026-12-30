import express, { type Response } from "express";
import { getMySchools } from "../models/members.js";
import { getAllUsers } from "../models/users.js";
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

export default router;
