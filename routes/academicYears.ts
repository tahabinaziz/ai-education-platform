import express, { type Response } from "express";
import {
  createAcademicYear,
  deleteAcademicYear,
  getAcademicYearById,
  getAcademicYears,
  updateAcademicYear,
} from "../models/academicYears.js";
import { createAcademicYearSchema, updateAcademicYearSchema } from "../schemas/academicYears.js";
import type { CustomRequest } from "../types/interface.js";
import { sendError } from "../utility/sendError.js";

const router = express.Router();

// routes/api.ts checks the login before every route in this file,
// so req.user and req.platform_role are always set here.

const duplicate = "This school already has an academic year with this name";

// Any logged-in user. Add ?school_id=1 for the years of one school.
router.get("/", async (req: CustomRequest, res: Response) => {
  try {
    const { school_id } = req.query;
    const academic_years = await getAcademicYears(school_id === undefined ? undefined : String(school_id));
    return res.json({ academic_years });
  } catch (error) {
    return sendError(res, error);
  }
});

// Any logged-in user.
router.get("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const academic_year = await getAcademicYearById(String(req.params.id));
    if (!academic_year) {
      return res.status(404).json({ error: "Academic year not found" });
    }
    return res.json({ academic_year });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only.
router.post("/", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const input = createAcademicYearSchema.parse(req.body);

    const academic_year = await createAcademicYear(input);
    if (!academic_year) {
      return res.status(404).json({ error: "School not found" });
    }
    return res.status(201).json({ academic_year });
  } catch (error) {
    return sendError(res, error, { duplicate });
  }
});

// Admins only.
router.put("/:id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const input = updateAcademicYearSchema.parse(req.body);

    const academic_year = await updateAcademicYear(String(req.params.id), input);
    if (!academic_year) {
      return res.status(404).json({ error: "Academic year not found" });
    }
    return res.json({ academic_year });
  } catch (error) {
    return sendError(res, error, { duplicate });
  }
});

// Admins only.
router.delete("/:id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const academic_year = await getAcademicYearById(String(req.params.id));
    if (!academic_year) {
      return res.status(404).json({ error: "Academic year not found" });
    }

    const deleted = await deleteAcademicYear(academic_year.id);
    if (!deleted) {
      return res.status(400).json({ error: "This academic year has classes, so it can't be deleted" });
    }
    return res.json({ message: "Academic year deleted" });
  } catch (error) {
    return sendError(res, error);
  }
});

export default router;
