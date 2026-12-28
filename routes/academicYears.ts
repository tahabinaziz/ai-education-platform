import express, { type Response } from "express";
import { canSeeSchool, managesSchool } from "../models/access.js";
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

// The years of the user's own schools. Add ?school_id=1 for the years of one school.
router.get("/", async (req: CustomRequest, res: Response) => {
  try {
    const { school_id } = req.query;
    const academic_years = await getAcademicYears(
      req.user!,
      school_id === undefined ? undefined : String(school_id),
    );
    return res.json({ academic_years });
  } catch (error) {
    return sendError(res, error);
  }
});

// Members of the school and parents of its students.
router.get("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const academic_year = await getAcademicYearById(String(req.params.id));
    if (!academic_year || !(await canSeeSchool(req.user!, academic_year.school_id))) {
      return res.status(404).json({ error: "Academic year not found" });
    }
    return res.json({ academic_year });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the school's own admins.
router.post("/", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesSchool(req.user!, req.body?.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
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

// Platform admins and the school's own admins.
router.put("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const year = await getAcademicYearById(String(req.params.id));
    if (!(await managesSchool(req.user!, year?.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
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

// Platform admins and the school's own admins.
router.delete("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const year = await getAcademicYearById(String(req.params.id));
    if (!(await managesSchool(req.user!, year?.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
    if (!year) {
      return res.status(404).json({ error: "Academic year not found" });
    }

    const deleted = await deleteAcademicYear(year.id);
    if (!deleted) {
      return res.status(400).json({ error: "This academic year has classes, so it can't be deleted" });
    }
    return res.json({ message: "Academic year deleted" });
  } catch (error) {
    return sendError(res, error);
  }
});

export default router;
