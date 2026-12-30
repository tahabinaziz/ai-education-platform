import express, { type Response } from "express";
import {
  createSubject,
  deleteSubject,
  getSubjectById,
  getSubjects,
  updateSubject,
} from "../models/subjects.js";
import { createSubjectSchema } from "../schemas/subjects.js";
import type { CustomRequest } from "../types/interface.js";
import { sendError } from "../utility/sendError.js";

const router = express.Router();

// routes/api.ts checks the login before every route in this file,
// so req.user and req.platform_role are always set here.

// Any logged-in user.
router.get("/", async (req: CustomRequest, res: Response) => {
  try {
    const subjects = await getSubjects();
    return res.json({ subjects });
  } catch (error) {
    return sendError(res, error);
  }
});

// Any logged-in user.
router.get("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const subject = await getSubjectById(String(req.params.id));
    if (!subject) {
      return res.status(404).json({ error: "Subject not found" });
    }
    return res.json({ subject });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only.
router.post("/", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const { code, name } = createSubjectSchema.parse(req.body);

    const subject = await createSubject(code, name);
    return res.status(201).json({ subject });
  } catch (error) {
    return sendError(res, error, { duplicate: "A subject with this code or name already exists" });
  }
});

// Admins only.
router.put("/:id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const { code, name } = createSubjectSchema.parse(req.body);

    const subject = await updateSubject(String(req.params.id), code, name);
    if (!subject) {
      return res.status(404).json({ error: "Subject not found" });
    }
    return res.json({ subject });
  } catch (error) {
    return sendError(res, error, { duplicate: "A subject with this code or name already exists" });
  }
});

// Admins only.
router.delete("/:id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const subject = await deleteSubject(String(req.params.id));
    if (!subject) {
      return res.status(404).json({ error: "Subject not found" });
    }
    return res.json({ message: "Subject deleted" });
  } catch (error) {
    return sendError(res, error, { inUse: "This subject is used by a syllabus, so it can't be deleted" });
  }
});

export default router;
