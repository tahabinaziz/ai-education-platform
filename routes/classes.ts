import express, { type Response } from "express";
import {
  addClassTeacher,
  createClass,
  deleteClass,
  getClassById,
  getClasses,
  getClassTeachers,
  gradeExists,
  removeClassTeacher,
  updateClass,
} from "../models/classes.js";
import {
  enrollInClass,
  getClassStudents,
  isClassTeacher,
  isInSchool,
  leaveClass,
} from "../models/enrollments.js";
import { getStudentById } from "../models/students.js";
import { addClassTeacherSchema, createClassSchema, updateClassSchema } from "../schemas/classes.js";
import { enrollInClassSchema } from "../schemas/students.js";
import type { CustomRequest } from "../types/interface.js";
import { sendError } from "../utility/sendError.js";

const router = express.Router();

// routes/api.ts checks the login before every route in this file,
// so req.user and req.platform_role are always set here.

const duplicate = "This academic year already has a class with this grade and name";

// Any logged-in user. Filter with ?school_id=1 or ?academic_year_id=1.
router.get("/", async (req: CustomRequest, res: Response) => {
  try {
    const { school_id, academic_year_id } = req.query;
    const classes = await getClasses({
      school_id: school_id === undefined ? undefined : String(school_id),
      academic_year_id: academic_year_id === undefined ? undefined : String(academic_year_id),
    });
    return res.json({ classes });
  } catch (error) {
    return sendError(res, error);
  }
});

// Any logged-in user. One class, with its teachers.
router.get("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!found) {
      return res.status(404).json({ error: "Class not found" });
    }
    const teachers = await getClassTeachers(found.id);
    return res.json({ class: { ...found, teachers } });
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
    const { academic_year_id, grade_id, name } = createClassSchema.parse(req.body);

    if (!(await gradeExists(grade_id))) {
      return res.status(404).json({ error: "Grade not found" });
    }
    const created = await createClass(academic_year_id, grade_id, name);
    if (!created) {
      return res.status(404).json({ error: "Academic year not found" });
    }
    return res.status(201).json({ class: created });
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
    const { grade_id, name } = updateClassSchema.parse(req.body);

    if (!(await gradeExists(grade_id))) {
      return res.status(404).json({ error: "Grade not found" });
    }
    const updated = await updateClass(String(req.params.id), grade_id, name);
    if (!updated) {
      return res.status(404).json({ error: "Class not found" });
    }
    return res.json({ class: updated });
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
    const found = await getClassById(String(req.params.id));
    if (!found) {
      return res.status(404).json({ error: "Class not found" });
    }

    const deleted = await deleteClass(found.id);
    if (!deleted) {
      return res.status(400).json({ error: "This class has students, so it can't be deleted" });
    }
    return res.json({ message: "Class deleted" });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only. Assigns a teacher to the class.
router.post("/:id/teachers", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const { user_id } = addClassTeacherSchema.parse(req.body);

    const found = await getClassById(String(req.params.id));
    if (!found) {
      return res.status(404).json({ error: "Class not found" });
    }

    const added = await addClassTeacher(found.id, user_id);
    if (!added) {
      return res.status(404).json({ error: "Active teacher not found" });
    }
    return res.status(201).json({ message: "Teacher added to the class" });
  } catch (error) {
    return sendError(res, error, { duplicate: "This teacher is already in the class" });
  }
});

// Admins only. Removes a teacher from the class. The teacher's account stays.
router.delete("/:id/teachers/:user_id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const removed = await removeClassTeacher(String(req.params.id), String(req.params.user_id));
    if (!removed) {
      return res.status(404).json({ error: "Teacher not found in this class" });
    }
    return res.json({ message: "Teacher removed from the class" });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins and the class's own teachers. The class's current students.
router.get("/:id/students", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!found) {
      return res.status(404).json({ error: "Class not found" });
    }
    if (req.platform_role !== "admin" && !(await isClassTeacher(found.id, req.user!.id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const students = await getClassStudents(found.id);
    return res.json({ students });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only. Enrolls a student, who must already be in the class's school.
router.post("/:id/students", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const { student_id } = enrollInClassSchema.parse(req.body);

    const found = await getClassById(String(req.params.id));
    if (!found) {
      return res.status(404).json({ error: "Class not found" });
    }
    const student = await getStudentById(String(student_id), req.user!);
    if (!student) {
      return res.status(404).json({ error: "Student not found" });
    }
    if (!(await isInSchool(found.school_id, student.id))) {
      return res.status(400).json({ error: "Enroll the student in this class's school first" });
    }

    const enrollment = await enrollInClass(found.id, student.id);
    if (!enrollment) {
      return res.status(400).json({ error: "This student is already in the class" });
    }
    return res.status(201).json({ enrollment });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only. Ends the student's time in the class, and keeps the history.
router.delete("/:id/students/:student_id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const ended = await leaveClass(String(req.params.id), String(req.params.student_id));
    if (!ended) {
      return res.status(404).json({ error: "Student not found in this class" });
    }
    return res.json({ message: "Student removed from the class" });
  } catch (error) {
    return sendError(res, error);
  }
});

export default router;
