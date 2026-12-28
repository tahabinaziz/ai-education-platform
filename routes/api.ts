import express, { type Response } from "express";
import sql from "../db.js";
import type { CustomRequest } from "../types/interface.js";

const router = express.Router();

// app.ts checks the login before every route in this file,
// so req.user and req.platform_role are always set here.

// The logged-in user, with any role.
router.get("/me", (req: CustomRequest, res: Response) => {
  return res.json({ user: req.user });
});

// Admins only.
router.get("/users", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const users = await sql`SELECT id, email, full_name, platform_role, status FROM users`;
    return res.json({ users });
  } catch (error) {
    console.error("Error fetching users:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
