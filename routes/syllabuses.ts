import express, { type Response } from "express";
import { canSeeCurriculum } from "../models/access.js";
import { isSyllabusInUse } from "../models/classSubjects.js";
import {
  createSyllabus,
  createUnit,
  deleteSyllabus,
  deleteUnit,
  getSyllabusById,
  getSyllabuses,
  getSyllabusLinks,
  getUnit,
  getUnits,
  updateSyllabus,
  updateUnit,
} from "../models/syllabuses.js";
import { createSyllabusSchema, createUnitSchema, updateSyllabusSchema, updateUnitSchema } from "../schemas/syllabuses.js";
import type { CustomRequest } from "../types/interface.js";
import { sendError } from "../utility/sendError.js";

const router = express.Router();

// routes/api.ts checks the login before every route in this file,
// so req.user and req.platform_role are always set here.

// The kind of unit each kind must be inside. A chapter is at the top.
const parentKinds = { chapter: undefined, topic: "chapter", subtopic: "topic" };

// What is wrong with the version, grade and subject of a syllabus, if anything.
async function findLinkError(input: { curriculum_version_id: number; grade_id: number; subject_id: number }) {
  const links = await getSyllabusLinks(input.curriculum_version_id, input.grade_id, input.subject_id);
  if (!links.version_curriculum_id) return { status: 404, error: "Curriculum version not found" };
  if (!links.grade_curriculum_id) return { status: 404, error: "Grade not found" };
  if (!links.subject_exists) return { status: 404, error: "Subject not found" };
  if (links.version_curriculum_id !== links.grade_curriculum_id) {
    return { status: 400, error: "The grade and the version belong to different curricula" };
  }
}

// What is wrong with the parent of a unit, if anything.
async function findParentError(
  syllabusId: number | string,
  input: { kind: keyof typeof parentKinds; parent_unit_id?: number | undefined },
) {
  const parentKind = parentKinds[input.kind];
  if (!parentKind) return input.parent_unit_id ? "A chapter can't have a parent unit" : undefined;
  const parent = input.parent_unit_id && (await getUnit(syllabusId, input.parent_unit_id));
  if (!parent || parent.kind !== parentKind) return `A ${input.kind} must be inside a ${parentKind} of this syllabus`;
}

// Platform admins see all syllabuses. Others see those of their own schools' curricula, without drafts.
router.get("/", async (req: CustomRequest, res: Response) => {
  try {
    const syllabuses = await getSyllabuses(req.user!);
    return res.json({ syllabuses });
  } catch (error) {
    return sendError(res, error);
  }
});

// The same rules as above. One syllabus, with its units.
router.get("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const syllabus = await getSyllabusById(String(req.params.id));
    if (!syllabus || !(await canSeeCurriculum(req.user!, syllabus.curriculum_id))) {
      return res.status(404).json({ error: "Syllabus not found" });
    }
    if (syllabus.status === "draft" && req.platform_role !== "platform_admin") {
      return res.status(404).json({ error: "Syllabus not found" });
    }
    const units = await getUnits(syllabus.id);
    return res.json({ syllabus: { ...syllabus, units } });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only. Adds a syllabus: one subject, for one grade, in one curriculum version.
router.post("/", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const input = createSyllabusSchema.parse(req.body);

    const problem = await findLinkError(input);
    if (problem) {
      return res.status(problem.status).json({ error: problem.error });
    }

    const syllabus = await createSyllabus(input);
    return res.status(201).json({ syllabus });
  } catch (error) {
    return sendError(res, error, { duplicate: "This syllabus already exists" });
  }
});

// Admins only.
router.put("/:id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const input = updateSyllabusSchema.parse(req.body);

    const problem = await findLinkError(input);
    if (problem) {
      return res.status(problem.status).json({ error: problem.error });
    }

    const current = await getSyllabusById(String(req.params.id));
    if (current && current.grade_id !== input.grade_id && (await isSyllabusInUse(current.id))) {
      return res.status(400).json({ error: "Classes use this syllabus, so its grade can't be changed" });
    }

    const syllabus = await updateSyllabus(String(req.params.id), input);
    if (!syllabus) {
      return res.status(404).json({ error: "Syllabus not found" });
    }
    return res.json({ syllabus });
  } catch (error) {
    return sendError(res, error, { duplicate: "This syllabus already exists" });
  }
});

// Admins only. Also deletes its units.
router.delete("/:id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const syllabus = await deleteSyllabus(String(req.params.id));
    if (!syllabus) {
      return res.status(404).json({ error: "Syllabus not found" });
    }
    return res.json({ message: "Syllabus deleted" });
  } catch (error) {
    return sendError(res, error, { inUse: "Classes use this syllabus, so it can't be deleted" });
  }
});

// Admins only. Adds a chapter, topic or subtopic to the syllabus in the URL.
router.post("/:id/units", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const input = createUnitSchema.parse(req.body);

    const syllabus = await getSyllabusById(String(req.params.id));
    if (!syllabus) {
      return res.status(404).json({ error: "Syllabus not found" });
    }

    const problem = await findParentError(syllabus.id, input);
    if (problem) {
      return res.status(400).json({ error: problem });
    }

    const unit = await createUnit(syllabus.id, input);
    return res.status(201).json({ unit });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only. The kind can't be changed, but a topic or subtopic can move to another parent.
router.put("/:id/units/:unit_id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const input = updateUnitSchema.parse(req.body);

    const current = await getUnit(String(req.params.id), String(req.params.unit_id));
    if (!current) {
      return res.status(404).json({ error: "Unit not found" });
    }
    if (current.kind !== input.kind) {
      return res.status(400).json({ error: "The kind of a unit can't be changed" });
    }

    const problem = await findParentError(String(req.params.id), input);
    if (problem) {
      return res.status(400).json({ error: problem });
    }

    const unit = await updateUnit(current.id, input);
    return res.json({ unit });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only. Also deletes the units inside it.
router.delete("/:id/units/:unit_id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const unit = await getUnit(String(req.params.id), String(req.params.unit_id));
    if (!unit) {
      return res.status(404).json({ error: "Unit not found" });
    }
    await deleteUnit(unit.id);
    return res.json({ message: "Unit deleted" });
  } catch (error) {
    return sendError(res, error);
  }
});

export default router;
