import express, { type Response } from "express";
import { canSeeCurriculum } from "../models/access.js";
import {
  createCurriculum,
  createGrade,
  createVersion,
  deleteCurriculum,
  deleteGrade,
  deleteVersion,
  getCurricula,
  getCurriculumById,
  getGrade,
  getGrades,
  getVersion,
  getVersions,
  updateCurriculum,
  updateGrade,
  updateVersion,
} from "../models/curricula.js";
import {
  createCurriculumSchema,
  createGradeSchema,
  createVersionSchema,
  updateGradeSchema,
  updateVersionSchema,
} from "../schemas/curricula.js";
import type { CustomRequest } from "../types/interface.js";
import { sendError } from "../utility/sendError.js";

const router = express.Router();

// routes/api.ts checks the login before every route in this file,
// so req.user and req.platform_role are always set here.

// Platform admins see all curricula. Others see only those of their own schools.
router.get("/", async (req: CustomRequest, res: Response) => {
  try {
    const curricula = await getCurricula(req.user!);
    return res.json({ curricula });
  } catch (error) {
    return sendError(res, error);
  }
});

// The same rules as above. One curriculum, with its versions and grades.
router.get("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const curriculum = await getCurriculumById(String(req.params.id));
    if (!curriculum || !(await canSeeCurriculum(req.user!, curriculum.id))) {
      return res.status(404).json({ error: "Curriculum not found" });
    }
    const versions = await getVersions(curriculum.id);
    const grades = await getGrades(curriculum.id);
    return res.json({ curriculum: { ...curriculum, versions, grades } });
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
    const { code, name, education_system } = createCurriculumSchema.parse(req.body);

    const curriculum = await createCurriculum(code, name, education_system);
    return res.status(201).json({ curriculum });
  } catch (error) {
    return sendError(res, error, { duplicate: "A curriculum with this code or name already exists" });
  }
});

// Admins only.
router.put("/:id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const { code, name, education_system } = createCurriculumSchema.parse(req.body);

    const curriculum = await updateCurriculum(String(req.params.id), code, name, education_system);
    if (!curriculum) {
      return res.status(404).json({ error: "Curriculum not found" });
    }
    return res.json({ curriculum });
  } catch (error) {
    return sendError(res, error, { duplicate: "A curriculum with this code or name already exists" });
  }
});

// Admins only. Also deletes its grades and versions.
router.delete("/:id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const curriculum = await getCurriculumById(String(req.params.id));
    if (!curriculum) {
      return res.status(404).json({ error: "Curriculum not found" });
    }

    const deleted = await deleteCurriculum(curriculum.id);
    if (!deleted) {
      return res.status(400).json({ error: "This curriculum has syllabuses. Delete them first" });
    }
    return res.json({ message: "Curriculum deleted" });
  } catch (error) {
    return sendError(res, error, { inUse: "This curriculum is used by a school, class or student, so it can't be deleted" });
  }
});

// Admins only. Adds a version, such as "2027", to the curriculum in the URL.
router.post("/:id/versions", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const input = createVersionSchema.parse(req.body);

    const curriculum = await getCurriculumById(String(req.params.id));
    if (!curriculum) {
      return res.status(404).json({ error: "Curriculum not found" });
    }

    const version = await createVersion(curriculum.id, input);
    return res.status(201).json({ version });
  } catch (error) {
    return sendError(res, error, {
      duplicate: "This curriculum already has a version with this label",
    });
  }
});

// Admins only.
router.put("/:id/versions/:version_id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const input = updateVersionSchema.parse(req.body);

    const version = await updateVersion(String(req.params.id), String(req.params.version_id), input);
    if (!version) {
      return res.status(404).json({ error: "Version not found in this curriculum" });
    }
    return res.json({ version });
  } catch (error) {
    return sendError(res, error, {
      duplicate: "This curriculum already has a version with this label",
    });
  }
});

// Admins only.
router.delete("/:id/versions/:version_id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const version = await getVersion(String(req.params.id), String(req.params.version_id));
    if (!version) {
      return res.status(404).json({ error: "Version not found in this curriculum" });
    }

    const deleted = await deleteVersion(version.id);
    if (!deleted) {
      return res.status(400).json({ error: "This version has syllabuses. Delete them first" });
    }
    return res.json({ message: "Version deleted" });
  } catch (error) {
    return sendError(res, error);
  }
});

// The same rules as for the curriculum. Its grades, in order.
router.get("/:id/grades", async (req: CustomRequest, res: Response) => {
  try {
    const curriculum = await getCurriculumById(String(req.params.id));
    if (!curriculum || !(await canSeeCurriculum(req.user!, curriculum.id))) {
      return res.status(404).json({ error: "Curriculum not found" });
    }
    const grades = await getGrades(curriculum.id);
    return res.json({ grades });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only. Adds a grade to the curriculum in the URL.
router.post("/:id/grades", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const { code, name, sort_order } = createGradeSchema.parse(req.body);

    const curriculum = await getCurriculumById(String(req.params.id));
    if (!curriculum) {
      return res.status(404).json({ error: "Curriculum not found" });
    }

    const grade = await createGrade(curriculum.id, code, name, sort_order);
    return res.status(201).json({ grade });
  } catch (error) {
    return sendError(res, error, {
      duplicate: "This curriculum already has a grade with this code or name",
    });
  }
});

// Admins only.
router.put("/:id/grades/:grade_id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const input = updateGradeSchema.parse(req.body);

    const grade = await updateGrade(String(req.params.id), String(req.params.grade_id), input);
    if (!grade) {
      return res.status(404).json({ error: "Grade not found in this curriculum" });
    }
    return res.json({ grade });
  } catch (error) {
    return sendError(res, error, {
      duplicate: "This curriculum already has a grade with this code or name",
    });
  }
});

// Admins only.
router.delete("/:id/grades/:grade_id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  const inUse = "This grade is used by a class, student or syllabus, so it can't be deleted";
  try {
    const grade = await getGrade(String(req.params.id), String(req.params.grade_id));
    if (!grade) {
      return res.status(404).json({ error: "Grade not found in this curriculum" });
    }

    const deleted = await deleteGrade(grade.id);
    if (!deleted) {
      return res.status(400).json({ error: inUse });
    }
    return res.json({ message: "Grade deleted" });
  } catch (error) {
    return sendError(res, error, { inUse });
  }
});

export default router;
