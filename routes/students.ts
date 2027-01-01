import express, { type Response } from "express";
import { getManagedSchoolIds, managesSchool, managesStudent } from "../models/access.js";
import { gradeExists } from "../models/classes.js";
import { getStudentPlaces } from "../models/enrollments.js";
import { findGradeError, getSchoolById } from "../models/schools.js";
import {
  claimStudent,
  createStudent,
  deleteStudent,
  getParents,
  getStudentById,
  hasParent,
  getStudents,
  hasOtherSchool,
  isOtherCurriculum,
  removeParent,
  saveClaimCode,
  updateParent,
  updateStudent,
} from "../models/students.js";
import { claimSchema, createStudentSchema, updateParentSchema, updateStudentSchema } from "../schemas/students.js";
import type { CustomRequest } from "../types/interface.js";
import { createClaimCode, hashClaimCode } from "../utility/claimCode.js";
import { sendError } from "../utility/sendError.js";

const router = express.Router();

const duplicate = "This student number is already used in this school";

// routes/api.ts checks the login before every route in this file,
// so req.user and req.platform_role are always set here.

// Platform admins see all students, school admins those in their school, teachers
// those in their classes, and parents their own children.
router.get("/", async (req: CustomRequest, res: Response) => {
  try {
    const students = await getStudents(req.user!);
    return res.json({ students });
  } catch (error) {
    return sendError(res, error);
  }
});

// The same rules as above. Only platform and school admins also see the parents.
router.get("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const student = await getStudentById(String(req.params.id), req.user!);
    if (!student) {
      return res.status(404).json({ error: "Student not found" });
    }
    const { schools, classes } = await getStudentPlaces(student.id, req.user!);
    const manages = await managesStudent(req.user!, String(student.id));
    const parents = manages ? await getParents(student.id) : undefined;
    return res.json({ student: { ...student, schools, classes, parents } });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins, and school admins for their own school. Creates the student,
// adds them to the school and saves the consent. School admins with one school
// don't need to send school_id. Without it, a platform admin's student has no school.
router.post("/", async (req: CustomRequest, res: Response) => {
  try {
    const ownSchools = await getManagedSchoolIds(req.user!);
    if (req.platform_role !== "platform_admin" && ownSchools.length === 0) {
      return res.status(403).json({ error: "No permission" });
    }
    const input = createStudentSchema.parse(req.body);
    if (!input.school_id && req.platform_role !== "platform_admin") {
      if (ownSchools.length > 1) {
        return res.status(400).json({ error: "You have more than one school, so send school_id" });
      }
      input.school_id = ownSchools[0];
    }
    if (!input.school_id && input.student_number) {
      return res.status(400).json({ error: "A student number needs a school, so send school_id" });
    }
    if (input.school_id && !(await managesSchool(req.user!, input.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
    if (input.school_id && !(await getSchoolById(String(input.school_id)))) {
      return res.status(404).json({ error: "School not found" });
    }
    if (!(await gradeExists(input.grade_id))) {
      return res.status(404).json({ error: "Grade not found" });
    }
    const problem = input.school_id && (await findGradeError(input.school_id, input.grade_id));
    if (problem) {
      return res.status(problem.status).json({ error: problem.error });
    }

    const student = await createStudent(input, req.user!.id);
    return res.status(201).json({ student });
  } catch (error) {
    return sendError(res, error, { duplicate });
  }
});

// Platform admins and the admins of the student's school. The student number
// belongs to a school, so it is only saved with that school's id.
router.put("/:id", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesStudent(req.user!, String(req.params.id)))) {
      return res.status(403).json({ error: "No permission" });
    }
    const input = updateStudentSchema.parse(req.body);
    if (!input.school_id && input.student_number) {
      return res.status(400).json({ error: "A student number needs a school, so send school_id" });
    }
    if (input.school_id && !(await managesSchool(req.user!, input.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
    if (!(await gradeExists(input.grade_id))) {
      return res.status(404).json({ error: "Grade not found" });
    }
    if (await isOtherCurriculum(String(req.params.id), input.grade_id)) {
      return res.status(400).json({ error: "This grade isn't in the curriculum of the student's school" });
    }

    const student = await updateStudent(String(req.params.id), input);
    if (!student) {
      return res.status(404).json({ error: "Student not found" });
    }
    return res.json({ student });
  } catch (error) {
    return sendError(res, error, { duplicate });
  }
});

// Platform admins and the admins of the student's school. Deletes the student for good, with their history and links to parents.
// To only take the student off the school, use DELETE /api/schools/:id/students/:student_id.
router.delete("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    if (!(await managesStudent(req.user!, id))) {
      return res.status(403).json({ error: "No permission" });
    }
    // One school may not delete another school's history.
    if (req.platform_role !== "platform_admin" && (await hasOtherSchool(id, req.user!))) {
      return res.status(400).json({
        error: "This student is or was also at another school, so only a platform admin can delete them",
      });
    }

    const deleted = await deleteStudent(id);
    if (!deleted) {
      return res.status(404).json({ error: "Student not found" });
    }
    return res.json({ message: "Student deleted" });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the admins of the student's school. Creates a code that lets one parent link to this student.
// The code is shown only now: the database keeps just its hash.
router.post("/:id/claim-codes", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesStudent(req.user!, String(req.params.id)))) {
      return res.status(403).json({ error: "No permission" });
    }
    const student = await getStudentById(String(req.params.id), req.user!);
    if (!student) {
      return res.status(404).json({ error: "Student not found" });
    }

    if (await hasParent(student.id)) {
      return res.status(400).json({ error: "This student already has a parent. Remove the child from that parent first" });
    }

    const code = createClaimCode();
    const { expires_at } = await saveClaimCode(student.id, hashClaimCode(code));
    return res.status(201).json({ code, expires_at });
  } catch (error) {
    return sendError(res, error);
  }
});

// Parents only. Links the logged-in parent to their child.
router.post("/claim", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "parent") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const { code, relationship } = claimSchema.parse(req.body);

    const { student, error } = await claimStudent(req.user!.id, hashClaimCode(code), relationship);
    if (error) {
      return res.status(400).json({ error });
    }
    return res.status(201).json({ student });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the admins of the student's school. Changes how the parent is related to this student.
router.put("/:id/parents/:user_id", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesStudent(req.user!, String(req.params.id)))) {
      return res.status(403).json({ error: "No permission" });
    }
    const { relationship } = updateParentSchema.parse(req.body);
    const parent = await updateParent(String(req.params.id), String(req.params.user_id), relationship);
    if (!parent) {
      return res.status(404).json({ error: "This parent isn't linked to the student" });
    }
    return res.json({ parent });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the admins of the student's school. Ends a parent's access to this student.
router.delete("/:id/parents/:user_id", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesStudent(req.user!, String(req.params.id)))) {
      return res.status(403).json({ error: "No permission" });
    }
    const removed = await removeParent(String(req.params.id), String(req.params.user_id));
    if (!removed) {
      return res.status(404).json({ error: "This parent isn't linked to the student" });
    }
    return res.json({ message: "Parent removed from the student" });
  } catch (error) {
    return sendError(res, error);
  }
});

export default router;
