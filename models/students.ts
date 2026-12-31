import type { z } from "zod";
import sql from "../db.js";
import type { createStudentSchema, updateStudentSchema } from "../schemas/students.js";
import type { AuthUser } from "../types/interface.js";
import { inManagedSchool, placeVisibleTo } from "./access.js";

type StudentInput = z.infer<typeof updateStudentSchema>;

// PRIVACY: which students (s) a user may see. Platform admins see all of them,
// school admins those now in their school, teachers those now in their classes,
// and parents their own children. Others see none.
function visibleTo(user: AuthUser) {
  if (user.platform_role === "platform_admin") return sql`true`;
  if (user.platform_role === "teacher" || user.platform_role === "school_admin") {
    return sql`(${inManagedSchool(user)} OR EXISTS (
      SELECT 1 FROM class_enrollments e
      JOIN class_teachers t ON t.class_id = e.class_id
      WHERE e.student_id = s.id AND e.ended_on IS NULL AND t.user_id = ${user.id}
    ))`;
  }
  if (user.platform_role === "parent") {
    return sql`EXISTS (
      SELECT 1 FROM guardian_links l WHERE l.student_id = s.id AND l.parent_user_id = ${user.id}
    )`;
  }
  return sql`false`;
}

// Each student comes with the schools they are in now.
export async function getStudents(user: AuthUser) {
  return await sql`
    SELECT s.id, s.full_name, s.birth_year, s.grade_id, g.name AS grade_name, s.school_name,
      COALESCE((
        SELECT json_agg(json_build_object('id', sc.id, 'name', sc.name) ORDER BY sc.name)
        FROM school_enrollments place JOIN schools sc ON sc.id = place.school_id
        WHERE place.student_id = s.id AND place.ended_on IS NULL AND ${placeVisibleTo(user)}
      ), '[]') AS schools
    FROM students s JOIN grades g ON g.id = s.grade_id
    WHERE ${visibleTo(user)}
    ORDER BY s.full_name, s.id
  `;
}

// Returns undefined if the student doesn't exist or this user may not see them.
// id comes from the URL, so it is compared as text: it may not be a number.
export async function getStudentById(id: string, user: AuthUser) {
  const [student] = await sql`
    SELECT s.id, s.full_name, s.birth_year, s.grade_id, g.name AS grade_name, s.school_name
    FROM students s JOIN grades g ON g.id = s.grade_id
    WHERE s.id::text = ${id} AND ${visibleTo(user)}
  `;
  return student;
}

// With a school_id, the student is also enrolled in that school.
// Creates the student, adds them to the school and saves the consent: all of it or nothing.
export async function createStudent(input: z.infer<typeof createStudentSchema>, adminId: number) {
  return await sql.begin(async (tx) => {
    const [student] = await tx`
      INSERT INTO students (full_name, birth_year, grade_id, school_name)
      VALUES (${input.full_name}, ${input.birth_year ?? null}, ${input.grade_id}, ${input.school_name ?? null})
      RETURNING id, full_name, birth_year, grade_id, school_name
    `;
    if (input.school_id) {
      await tx`
        INSERT INTO school_enrollments (school_id, student_id, student_number)
        VALUES (${input.school_id}, ${student.id}, ${input.student_number ?? null})
      `;
    }
    await tx`
      INSERT INTO consents (student_id, given_by, basis, policy_version)
      VALUES (${student.id}, ${adminId}, 'school', ${input.policy_version})
    `;
    return student;
  });
}

// Does the grade belong to another curriculum than that of a school the student is in now?
export async function isOtherCurriculum(studentId: string, gradeId: number) {
  const rows = await sql`
    SELECT 1 FROM school_enrollments e
    JOIN schools sc ON sc.id = e.school_id
    JOIN grades g ON g.id = ${gradeId}
    WHERE e.student_id::text = ${studentId} AND e.ended_on IS NULL AND sc.curriculum_id <> g.curriculum_id
  `;
  return rows.length > 0;
}

// With a school_id, also saves the student number in that school.
// Returns undefined if the student doesn't exist.
export async function updateStudent(id: string, input: StudentInput) {
  return await sql.begin(async (tx) => {
    const [student] = await tx`
      UPDATE students SET
        full_name = ${input.full_name},
        birth_year = ${input.birth_year ?? null},
        grade_id = ${input.grade_id},
        school_name = ${input.school_name ?? null}
      WHERE id::text = ${id}
      RETURNING id, full_name, birth_year, grade_id, school_name
    `;
    if (student && input.school_id) {
      await tx`
        UPDATE school_enrollments SET student_number = ${input.student_number ?? null}
        WHERE school_id = ${input.school_id} AND student_id = ${student.id} AND ended_on IS NULL
      `;
    }
    return student;
  });
}

// Also deletes the student's history, codes and links to parents. Returns
// undefined, and deletes nothing, while the student is in a school or class.
export async function deleteStudent(id: number) {
  const [student] = await sql`
    DELETE FROM students
    WHERE id = ${id}
      AND NOT EXISTS (SELECT 1 FROM school_enrollments WHERE student_id = ${id} AND ended_on IS NULL)
      AND NOT EXISTS (SELECT 1 FROM class_enrollments WHERE student_id = ${id} AND ended_on IS NULL)
    RETURNING id
  `;
  return student;
}

// ----- Parents -----

export async function getParents(studentId: number) {
  return await sql`
    SELECT u.id, u.full_name, u.email, l.relationship
    FROM guardian_links l JOIN users u ON u.id = l.parent_user_id
    WHERE l.student_id = ${studentId}
    ORDER BY u.full_name
  `;
}

// The code works once, for 7 days.
export async function saveClaimCode(studentId: number, codeHash: string) {
  const [saved] = await sql`
    INSERT INTO student_claim_codes (student_id, code_hash, expires_at)
    VALUES (${studentId}, ${codeHash}, now() + interval '7 days')
    RETURNING expires_at
  `;
  return saved;
}

// Uses up the code and links the parent to the student. Returns undefined if the
// code is wrong, used or expired. In one transaction, so if the parent is
// already linked, the error also leaves the code unused.
export async function claimStudent(parentId: number, codeHash: string, relationship: string) {
  return await sql.begin(async (tx) => {
    const [code] = await tx`
      UPDATE student_claim_codes SET used_by = ${parentId}
      WHERE code_hash = ${codeHash} AND used_by IS NULL AND expires_at > now()
      RETURNING student_id
    `;
    if (!code) return undefined;

    await tx`
      INSERT INTO guardian_links (parent_user_id, student_id, relationship)
      VALUES (${parentId}, ${code.student_id}, ${relationship})
    `;
    const [student] = await tx`SELECT id, full_name FROM students WHERE id = ${code.student_id}`;
    return student;
  });
}

// Returns undefined if this parent isn't linked to the student.
export async function removeParent(studentId: string, parentId: string) {
  const [removed] = await sql`
    DELETE FROM guardian_links
    WHERE student_id::text = ${studentId} AND parent_user_id::text = ${parentId}
    RETURNING id
  `;
  return removed;
}
