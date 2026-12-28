import express, { type Response } from "express";
import { enrollInSchool, getSchoolStudents, leaveSchool } from "../models/enrollments.js";
import {
  createSchool,
  deleteSchool,
  getSchoolById,
  getSchools,
  updateSchool,
} from "../models/schools.js";
import { getStudentById } from "../models/students.js";
import { createSchoolSchema, updateSchoolSchema } from "../schemas/schools.js";
import { enrollInSchoolSchema } from "../schemas/students.js";
import type { CustomRequest } from "../types/interface.js";
import { sendError } from "../utility/sendError.js";

const router = express.Router();

// routes/api.ts checks the login before every route in this file,
// so req.user and req.platform_role are always set here.

// Any logged-in user. Only admins see schools that aren't active.
router.get("/", async (req: CustomRequest, res: Response) => {
  try {
    const schools = await getSchools(req.platform_role !== "admin");
    return res.json({ schools });
  } catch (error) {
    return sendError(res, error);
  }
});

// Any logged-in user. Only admins see schools that aren't active.
router.get("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const school = await getSchoolById(String(req.params.id));
    if (!school || (school.status !== "active" && req.platform_role !== "admin")) {
      return res.status(404).json({ error: "School not found" });
    }
    return res.json({ school });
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
    const school = await createSchool(createSchoolSchema.parse(req.body));
    return res.status(201).json({ school });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only.
router.put("/:id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const input = updateSchoolSchema.parse(req.body);

    const school = await updateSchool(String(req.params.id), input);
    if (!school) {
      return res.status(404).json({ error: "School not found" });
    }
    return res.json({ school });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only.
router.delete("/:id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const school = await getSchoolById(String(req.params.id));
    if (!school) {
      return res.status(404).json({ error: "School not found" });
    }

    const deleted = await deleteSchool(school.id);
    if (!deleted) {
      return res.status(400).json({
        error: "This school has academic years, classes, members or students, so it can't be deleted",
      });
    }
    return res.json({ message: "School deleted" });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only. The school's current students.
router.get("/:id/students", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const school = await getSchoolById(String(req.params.id));
    if (!school) {
      return res.status(404).json({ error: "School not found" });
    }
    const students = await getSchoolStudents(school.id);
    return res.json({ students });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only. Enrolls a student in the school.
router.post("/:id/students", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const { student_id, student_number } = enrollInSchoolSchema.parse(req.body);

    const school = await getSchoolById(String(req.params.id));
    if (!school) {
      return res.status(404).json({ error: "School not found" });
    }
    const student = await getStudentById(String(student_id), req.user!);
    if (!student) {
      return res.status(404).json({ error: "Student not found" });
    }

    const enrollment = await enrollInSchool(school.id, student.id, student_number);
    if (!enrollment) {
      return res.status(400).json({ error: "This student is already in the school" });
    }
    return res.status(201).json({ enrollment });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only. Ends the student's time in the school and its classes, and keeps the history.
router.delete("/:id/students/:student_id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const ended = await leaveSchool(String(req.params.id), String(req.params.student_id));
    if (!ended) {
      return res.status(404).json({ error: "Student not found in this school" });
    }
    return res.json({ message: "Student removed from the school" });
  } catch (error) {
    return sendError(res, error);
  }
});

export default router;
