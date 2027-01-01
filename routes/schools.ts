import express, { type Response } from "express";
import { canSeeSchool, managesSchool } from "../models/access.js";
import { getCurriculumById } from "../models/curricula.js";
import { enrollInSchool, getSchoolStudents, isInSchool, leaveSchool } from "../models/enrollments.js";
import { addMember, canBeMember, getMemberRole, getMembers, removeMember, worksElsewhere } from "../models/members.js";
import {
  createSchool,
  deleteSchool,
  findGradeError,
  getSchoolById,
  getSchools,
  hasOtherGrades,
  updateSchool,
} from "../models/schools.js";
import {
  assignChild,
  getSchoolParents,
  getStudentById,
  isParentElsewhere,
  isSchoolParent,
  leaveSchoolAsParent,
} from "../models/students.js";
import { deleteUser, getUserStatus, updateUser } from "../models/users.js";
import { addMemberSchema, createSchoolSchema, updateSchoolSchema } from "../schemas/schools.js";
import { assignChildSchema, enrollInSchoolSchema } from "../schemas/students.js";
import { updateUserSchema } from "../schemas/users.js";
import type { CustomRequest } from "../types/interface.js";
import { sendError } from "../utility/sendError.js";

const router = express.Router();

// routes/api.ts checks the login before every route in this file,
// so req.user and req.platform_role are always set here.

// Platform admins see all schools. School admins and teachers see the schools they
// work at, and parents their children's schools.
router.get("/", async (req: CustomRequest, res: Response) => {
  try {
    const schools = await getSchools(req.user!);
    return res.json({ schools });
  } catch (error) {
    return sendError(res, error);
  }
});

// The same rules as above.
router.get("/:id", async (req: CustomRequest, res: Response) => {
  try {
    const school = await getSchoolById(String(req.params.id));
    if (!school || !(await canSeeSchool(req.user!, school.id))) {
      return res.status(404).json({ error: "School not found" });
    }
    return res.json({ school });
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
    const input = createSchoolSchema.parse(req.body);
    if (!(await getCurriculumById(String(input.curriculum_id)))) {
      return res.status(404).json({ error: "Curriculum not found" });
    }

    const school = await createSchool(input);
    return res.status(201).json({ school });
  } catch (error) {
    return sendError(res, error);
  }
});

// Admins only.
router.put("/:id", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const input = updateSchoolSchema.parse(req.body);
    if (!(await getCurriculumById(String(input.curriculum_id)))) {
      return res.status(404).json({ error: "Curriculum not found" });
    }
    if (await hasOtherGrades(String(req.params.id), input.curriculum_id)) {
      return res.status(400).json({
        error: "This school has classes or students with grades from another curriculum",
      });
    }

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
  if (req.platform_role !== "platform_admin") {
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

// Platform admins and the school's own admins. The school's current students.
router.get("/:id/students", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesSchool(req.user!, req.params.id))) {
      return res.status(403).json({ error: "No permission" });
    }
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

// Platform admins and the school's own admins. Enrolls a student in the school.
router.post("/:id/students", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesSchool(req.user!, req.params.id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const { student_id, student_number } = enrollInSchoolSchema.parse(req.body);

    const school = await getSchoolById(String(req.params.id));
    if (!school) {
      return res.status(404).json({ error: "School not found" });
    }
    const student = await getStudentById(String(student_id), req.user!);
    if (!student) {
      return res.status(404).json({ error: "Student not found" });
    }
    const problem = await findGradeError(school.id, student.grade_id);
    if (problem) {
      return res.status(problem.status).json({ error: problem.error });
    }

    const enrollment = await enrollInSchool(school.id, student.id, student_number);
    if (!enrollment) {
      return res.status(400).json({ error: "This student is already in the school" });
    }
    return res.status(201).json({ enrollment });
  } catch (error) {
    return sendError(res, error, { duplicate: "This student number is already used in this school" });
  }
});

// Platform admins and the school's own admins. Ends the student's time in the school and its classes, and keeps the history.
router.delete("/:id/students/:student_id", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesSchool(req.user!, req.params.id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const ended = await leaveSchool(String(req.params.id), String(req.params.student_id));
    if (!ended) {
      return res.status(404).json({ error: "Student not found in this school" });
    }
    return res.json({ message: "Student removed from the school" });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the school's own admins. The parents of the school's current students, and those who joined without a child.
router.get("/:id/parents", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesSchool(req.user!, req.params.id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const school = await getSchoolById(String(req.params.id));
    if (!school) {
      return res.status(404).json({ error: "School not found" });
    }
    const parents = await getSchoolParents(school.id);
    return res.json({ parents });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the school's own admins. Links one of the school's students to a parent who
// already belongs to the school, so a school can't link a child to just any account. A child has one parent.
router.post("/:id/parents/:user_id/children", async (req: CustomRequest, res: Response) => {
  try {
    const schoolId = String(req.params.id);
    const userId = String(req.params.user_id);
    if (!(await managesSchool(req.user!, schoolId))) {
      return res.status(403).json({ error: "No permission" });
    }
    const { student_id, relationship } = assignChildSchema.parse(req.body);
    if (!(await isSchoolParent(schoolId, userId))) {
      return res.status(404).json({ error: "Parent not found in this school" });
    }
    if (!(await isInSchool(Number(schoolId), student_id))) {
      return res.status(404).json({ error: "Student not found in this school" });
    }
    const parent = await assignChild(userId, student_id, relationship);
    if (!parent) {
      return res.status(400).json({ error: "This student already has a parent. Remove the child from that parent first" });
    }
    return res.status(201).json({ parent });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the school's own admins. Takes a parent without children off the school. Their account stays.
router.delete("/:id/parents/:user_id", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesSchool(req.user!, req.params.id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const left = await leaveSchoolAsParent(String(req.params.id), String(req.params.user_id));
    if (!left) {
      return res.status(400).json({ error: "This parent isn't in the school, or still has a child there" });
    }
    return res.json({ message: "Parent removed from the school" });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the school's own admins. The school's current teachers and school admins.
router.get("/:id/members", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesSchool(req.user!, req.params.id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const school = await getSchoolById(String(req.params.id));
    if (!school) {
      return res.status(404).json({ error: "School not found" });
    }
    const members = await getMembers(school.id);
    return res.json({ members });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins only. Adds a teacher or school admin directly. School admins send an invitation instead.
router.post("/:id/members", async (req: CustomRequest, res: Response) => {
  if (req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "No permission" });
  }

  try {
    const { user_id, role } = addMemberSchema.parse(req.body);

    const school = await getSchoolById(String(req.params.id));
    if (!school) {
      return res.status(404).json({ error: "School not found" });
    }
    if (!(await canBeMember(user_id, role))) {
      return res.status(404).json({ error: "No active user who can have this role was found" });
    }

    const member = await addMember(school.id, user_id, role);
    if (!member) {
      return res.status(400).json({ error: "This user is already in the school" });
    }
    return res.status(201).json({ member });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the school's own admins. Removes the user from the school and its classes. Their account stays.
router.delete("/:id/members/:user_id", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesSchool(req.user!, req.params.id))) {
      return res.status(403).json({ error: "No permission" });
    }
    // School admins remove teachers. Only platform admins remove a school admin.
    const role = await getMemberRole(String(req.params.id), String(req.params.user_id));
    if (role === "school_admin" && req.platform_role !== "platform_admin") {
      return res.status(403).json({ error: "Only a platform admin can remove a school admin" });
    }

    const removed = await removeMember(String(req.params.id), String(req.params.user_id));
    if (!removed) {
      return res.status(404).json({ error: "User not found in this school" });
    }
    return res.json({ message: "User removed from the school" });
  } catch (error) {
    return sendError(res, error);
  }
});

// Why the logged-in user can't change the account in the URL, if there is a reason.
// School admins only change teachers who work at no other school and parents who belong to no other school,
// because an account is shared by all schools, and never a suspended account, so they can't undo a suspension.
async function findAccountError(req: CustomRequest) {
  const schoolId = String(req.params.id);
  const userId = String(req.params.user_id);
  if (!(await managesSchool(req.user!, schoolId))) return { status: 403, error: "No permission" };
  if (userId === String(req.user!.id)) return { status: 400, error: "You can't change your own account" };

  const role = (await getMemberRole(schoolId, userId)) ?? ((await isSchoolParent(schoolId, userId)) ? "parent" : undefined);
  if (!role) return { status: 404, error: "User not found in this school" };
  if (req.platform_role === "platform_admin") return;

  if (role === "school_admin") return { status: 403, error: "Only a platform admin can change a school admin" };
  if (role === "parent" && (await isParentElsewhere(schoolId, userId))) {
    return {
      status: 400,
      error: "This parent also belongs to another school, so only a platform admin can change the account",
    };
  }
  if (await worksElsewhere(schoolId, userId)) {
    return {
      status: 400,
      error: "This teacher also works at another school, so only a platform admin can change the account",
    };
  }
  if ((await getUserStatus(userId)) === "suspended") {
    return { status: 403, error: "Only a platform admin can change a suspended account" };
  }
}

// Platform admins and the school's own admins. Changes the account's name, status and password, so it applies to the login.
router.put("/:id/users/:user_id", async (req: CustomRequest, res: Response) => {
  try {
    const problem = await findAccountError(req);
    if (problem) {
      return res.status(problem.status).json({ error: problem.error });
    }
    const input = updateUserSchema.parse(req.body);
    const user = await updateUser(String(req.params.user_id), input);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }
    return res.json({ user });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins and the school's own admins. Deletes the account for good, unless the user still has classes or consents. A parent's children stay.
// To only take the user off the school, use DELETE /:id/members/:user_id.
router.delete("/:id/users/:user_id", async (req: CustomRequest, res: Response) => {
  try {
    const problem = await findAccountError(req);
    if (problem) {
      return res.status(problem.status).json({ error: problem.error });
    }
    const deleted = await deleteUser(String(req.params.user_id));
    if (!deleted) {
      return res.status(400).json({ error: "This user still has classes or consents, so the account can't be deleted" });
    }
    return res.json({ message: "User deleted" });
  } catch (error) {
    return sendError(res, error);
  }
});

export default router;
