import express, { type Response } from "express";
import { getAcademicYearById } from "../models/academicYears.js";
import { canSeeSchool, managesSchool } from "../models/access.js";
import {
  addClassTeacher,
  createClass,
  deleteClass,
  getClassById,
  getClasses,
  getClassTeachers,
  removeClassTeacher,
  updateClass,
} from "../models/classes.js";
import {
  addClassSubject,
  canTeachIn,
  changeSubjectTeacher,
  getClassSubjects,
  hasSubjects,
  isClassSubject,
  removeClassSubject,
} from "../models/classSubjects.js";
import {
  enrollInClass,
  getClassStudents,
  isClassTeacher,
  isInSchool,
  leaveClass,
} from "../models/enrollments.js";
import { findGradeError } from "../models/schools.js";
import { getStudentById } from "../models/students.js";
import { getSyllabusById } from "../models/syllabuses.js";
import {
  addClassSubjectSchema,
  addClassTeacherSchema,
  createClassSchema,
  updateClassSchema,
  updateClassSubjectSchema,
} from "../schemas/classes.js";
import { enrollInClassSchema } from "../schemas/students.js";
import type { CustomRequest } from "../types/interface.js";
import { sendError } from "../utility/sendError.js";

const router = express.Router();

// routes/api.ts checks the login before every route in this file,
// so req.user and req.platform_role are always set here.

const duplicate = "This academic year already has a class with this grade and name";

// The classes of the user's own schools. Filter with ?school_id=1, ?academic_year_id=1 or ?teacher_id=1.
router.get("/", async (req: CustomRequest, res: Response) => {
  try {
    const { school_id, academic_year_id, teacher_id } = req.query;
    const classes = await getClasses(req.user!, {
      school_id: school_id === undefined ? undefined : String(school_id),
      academic_year_id: academic_year_id === undefined ? undefined : String(academic_year_id),
      teacher_id: teacher_id === undefined ? undefined : String(teacher_id),
    });
    return res.json({ classes });
  } catch (error) {
    return sendError(res, error);
  }
});

// Members of the school and parents of its students. One class, with its teachers.
router.get("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!found || !(await canSeeSchool(req.user!, found.school_id))) {
      return res.status(404).json({ error: "Class not found" });
    }
    const teachers = await getClassTeachers(found.id);
    return res.json({ class: { ...found, teachers } });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the school's own admins.
router.post("/", async (req: CustomRequest, res: Response) => {
  try {
    // The school comes from the academic year in the request.
    const year = await getAcademicYearById(String(req.body?.academic_year_id));
    if (!(await managesSchool(req.user!, year?.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const { academic_year_id, grade_id, name } = createClassSchema.parse(req.body);

    if (!year) {
      return res.status(404).json({ error: "Academic year not found" });
    }
    const problem = await findGradeError(year.school_id, grade_id);
    if (problem) {
      return res.status(problem.status).json({ error: problem.error });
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

// Platform admins and the school's own admins.
router.put("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!(await managesSchool(req.user!, found?.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const { grade_id, name } = updateClassSchema.parse(req.body);

    if (!found) {
      return res.status(404).json({ error: "Class not found" });
    }
    const problem = await findGradeError(found.school_id, grade_id);
    if (problem) {
      return res.status(problem.status).json({ error: problem.error });
    }
    if (found.grade_id !== grade_id && (await hasSubjects(found.id))) {
      return res.status(400).json({ error: "Remove the class's subjects before you change its grade" });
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

// Platform admins and the school's own admins.
router.delete("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!(await managesSchool(req.user!, found?.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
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

// Platform admins and the school's own admins. Assigns a teacher to the class.
router.post("/:id/teachers", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!(await managesSchool(req.user!, found?.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const { user_id } = addClassTeacherSchema.parse(req.body);

    if (!found) {
      return res.status(404).json({ error: "Class not found" });
    }

    const added = await addClassTeacher(found.id, user_id);
    if (!added) {
      return res.status(404).json({ error: "No active teacher of this school has this id" });
    }
    return res.status(201).json({ message: "Teacher added to the class" });
  } catch (error) {
    return sendError(res, error, { duplicate: "This teacher is already in the class" });
  }
});

// Platform admins and the school's own admins. Removes a teacher from the class. The teacher's account stays.
router.delete("/:id/teachers/:user_id", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!(await managesSchool(req.user!, found?.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const removed = await removeClassTeacher(String(req.params.id), String(req.params.user_id));
    if (!removed) {
      return res.status(404).json({ error: "Teacher not found in this class" });
    }
    return res.json({ message: "Teacher removed from the class" });
  } catch (error) {
    return sendError(res, error);
  }
});

// Members of the school and parents of its students. What the class studies, and who teaches it.
router.get("/:id/subjects", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!found || !(await canSeeSchool(req.user!, found.school_id))) {
      return res.status(404).json({ error: "Class not found" });
    }
    const subjects = await getClassSubjects(found.id);
    return res.json({ subjects });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the school's own admins. Adds a syllabus of the class's grade.
router.post("/:id/subjects", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!(await managesSchool(req.user!, found?.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const { syllabus_id, teacher_id } = addClassSubjectSchema.parse(req.body);

    if (!found) {
      return res.status(404).json({ error: "Class not found" });
    }
    const syllabus = await getSyllabusById(String(syllabus_id));
    if (!syllabus || syllabus.status !== "active") {
      return res.status(404).json({ error: "No active syllabus has this id" });
    }
    if (syllabus.grade_id !== found.grade_id) {
      return res.status(400).json({ error: "This syllabus is for a different grade than the class" });
    }
    if (teacher_id !== null && !(await canTeachIn(found.school_id, teacher_id))) {
      return res.status(404).json({ error: "No active teacher of this school has this id" });
    }

    const subject = await addClassSubject(found.id, syllabus_id, teacher_id);
    return res.status(201).json({ subject });
  } catch (error) {
    return sendError(res, error, { duplicate: "This class already has this syllabus" });
  }
});

// Platform admins and the school's own admins. Changes who teaches the subject.
router.put("/:id/subjects/:syllabus_id", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!(await managesSchool(req.user!, found?.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const { teacher_id } = updateClassSubjectSchema.parse(req.body);

    const syllabusId = String(req.params.syllabus_id);
    if (!found || !(await isClassSubject(found.id, syllabusId))) {
      return res.status(404).json({ error: "Subject not found in this class" });
    }
    if (teacher_id !== null && !(await canTeachIn(found.school_id, teacher_id))) {
      return res.status(404).json({ error: "No active teacher of this school has this id" });
    }

    const subject = await changeSubjectTeacher(found.id, syllabusId, teacher_id);
    return res.json({ subject });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the school's own admins. The shared syllabus stays.
router.delete("/:id/subjects/:syllabus_id", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!(await managesSchool(req.user!, found?.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const removed = await removeClassSubject(String(req.params.id), String(req.params.syllabus_id));
    if (!removed) {
      return res.status(404).json({ error: "Subject not found in this class" });
    }
    return res.json({ message: "Subject removed from the class" });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins, the school's own admins and the class's own teachers. The class's current students.
router.get("/:id/students", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!found) {
      return res.status(404).json({ error: "Class not found" });
    }
    const allowed =
      (await managesSchool(req.user!, found.school_id)) || (await isClassTeacher(found.id, req.user!.id));
    if (!allowed) {
      return res.status(403).json({ error: "No permission" });
    }
    const students = await getClassStudents(found.id);
    return res.json({ students });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the school's own admins. Enrolls a student, who must already be in the class's school.
router.post("/:id/students", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!(await managesSchool(req.user!, found?.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const { student_id } = enrollInClassSchema.parse(req.body);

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

    const { enrollment, current } = await enrollInClass(found.id, found.academic_year_id, student.id);
    if (current) {
      const error =
        current.id === found.id
          ? "This student is already in the class"
          : `${student.full_name} is already in class ${current.name} this academic year. Remove them from that class first`;
      return res.status(400).json({ error });
    }
    return res.status(201).json({ enrollment });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the school's own admins. Ends the student's time in the class, and keeps the history.
router.delete("/:id/students/:student_id", async (req: CustomRequest, res: Response) => {
  try {
    const found = await getClassById(String(req.params.id));
    if (!(await managesSchool(req.user!, found?.school_id))) {
      return res.status(403).json({ error: "No permission" });
    }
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
