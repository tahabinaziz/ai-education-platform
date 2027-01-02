import type { TransactionSql } from "postgres";
import type { z } from "zod";
import sql from "../db.js";
import type { createStudentSchema, updateStudentSchema } from "../schemas/students.js";
import type { AuthUser } from "../types/interface.js";
import { getManagedSchoolIds, inManagedSchool, placeVisibleTo } from "./access.js";
import { createStudentNumber } from "./enrollments.js";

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

// Each student comes with the schools they are in now, and their classes of this and
// coming academic years, with what they study there and who teaches it.
export async function getStudents(user: AuthUser) {
  return await sql`
    SELECT s.id, s.full_name, s.birth_year, s.grade_id, g.name AS grade_name, s.school_name,
      COALESCE((
        SELECT json_agg(json_build_object('id', sc.id, 'name', sc.name) ORDER BY sc.name)
        FROM school_enrollments place JOIN schools sc ON sc.id = place.school_id
        WHERE place.student_id = s.id AND place.ended_on IS NULL AND ${placeVisibleTo(user)}
      ), '[]') AS schools,
      ARRAY(
        SELECT json_build_object(
          'id', place.id, 'name', place.name, 'academic_year_name', y.name,
          'subjects', ARRAY(
            SELECT json_build_object('name', sub.name, 'teacher_name', u.full_name)
            FROM class_subjects cs
            JOIN syllabuses sy ON sy.id = cs.syllabus_id
            JOIN subjects sub ON sub.id = sy.subject_id
            LEFT JOIN users u ON u.id = cs.teacher_id
            WHERE cs.class_id = place.id
            ORDER BY sub.name
          )
        )
        FROM class_enrollments e
        JOIN classes place ON place.id = e.class_id
        JOIN academic_years y ON y.id = place.academic_year_id
        WHERE e.student_id = s.id AND e.ended_on IS NULL AND y.ends_on >= CURRENT_DATE
          AND ${placeVisibleTo(user)}
        ORDER BY y.starts_on, place.name
      ) AS classes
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
      const number = input.student_number ?? (await createStudentNumber(tx, input.school_id));
      await tx`
        INSERT INTO school_enrollments (school_id, student_id, student_number)
        VALUES (${input.school_id}, ${student.id}, ${number})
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
      const number = input.student_number ?? (await createStudentNumber(tx, input.school_id));
      await tx`
        UPDATE school_enrollments SET student_number = ${number}
        WHERE school_id = ${input.school_id} AND student_id = ${student.id} AND ended_on IS NULL
      `;
    }
    return student;
  });
}

// Is or was the student in a school this user isn't a school admin of?
export async function hasOtherSchool(id: string, user: AuthUser) {
  const ownSchools = await getManagedSchoolIds(user);
  const rows = await sql`
    SELECT 1 FROM school_enrollments
    WHERE student_id::text = ${id} AND school_id <> ALL(${ownSchools}::int[])
  `;
  return rows.length > 0;
}

// Deletes the student for good, with their schools, classes, consents, codes and
// links to parents. Returns undefined if the student doesn't exist.
export async function deleteStudent(id: string) {
  const [student] = await sql`DELETE FROM students WHERE id::text = ${id} RETURNING id`;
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

// The parents of the students now in the school, and the parents who joined with an
// invitation but have no child there, with the relationship in their newest invitation.
// A parent with two children is listed twice.
export async function getSchoolParents(schoolId: number) {
  return await sql`
    SELECT l.id, u.id AS user_id, u.full_name, u.email, u.status, l.relationship, l.created_on,
      s.id AS student_id, s.full_name AS student_name
    FROM guardian_links l
    JOIN users u ON u.id = l.parent_user_id
    JOIN students s ON s.id = l.student_id
    WHERE EXISTS (
      SELECT 1 FROM school_enrollments e
      WHERE e.student_id = s.id AND e.school_id = ${schoolId} AND e.ended_on IS NULL
    )
    UNION ALL
    SELECT NULL, u.id, u.full_name, u.email, u.status,
      (array_agg(i.relationship ORDER BY i.accepted_at DESC))[1], min(i.accepted_at), NULL, NULL
    FROM invitations i JOIN users u ON u.id = i.accepted_by
    WHERE i.school_id = ${schoolId} AND i.role = 'parent' AND NOT EXISTS (
      SELECT 1 FROM guardian_links l JOIN school_enrollments e ON e.student_id = l.student_id
      WHERE l.parent_user_id = u.id AND e.school_id = ${schoolId} AND e.ended_on IS NULL
    )
    GROUP BY u.id
    ORDER BY full_name, student_name, user_id
  `;
}

// A parent belongs to a school if they have a child there now, or joined it with an invitation.
// Does this parent belong to this school?
export async function isSchoolParent(schoolId: string, userId: string) {
  const rows = await sql`
    SELECT 1 FROM guardian_links l JOIN school_enrollments e ON e.student_id = l.student_id
    WHERE l.parent_user_id::text = ${userId} AND e.school_id::text = ${schoolId} AND e.ended_on IS NULL
    UNION ALL
    SELECT 1 FROM invitations
    WHERE accepted_by::text = ${userId} AND school_id::text = ${schoolId} AND role = 'parent'
  `;
  return rows.length > 0;
}

// Does this parent belong to any school other than this one?
export async function isParentElsewhere(schoolId: string, userId: string) {
  const rows = await sql`
    SELECT 1 FROM guardian_links l JOIN school_enrollments e ON e.student_id = l.student_id
    WHERE l.parent_user_id::text = ${userId} AND e.school_id::text <> ${schoolId} AND e.ended_on IS NULL
    UNION ALL
    SELECT 1 FROM invitations
    WHERE accepted_by::text = ${userId} AND school_id::text <> ${schoolId} AND role = 'parent'
  `;
  return rows.length > 0;
}

// Did someone with this email already join the school as a parent?
export async function hasParentEmail(schoolId: number, email: string) {
  const parents = await getSchoolParents(schoolId);
  return parents.some((parent) => parent.email.toLowerCase() === email);
}

// A child can have only one parent account. Returns the id of the parent linked to the
// student, or undefined. Locks the student until the transaction ends, so two parents
// at once can't both be linked.
export async function getLinkedParent(tx: TransactionSql, studentId: number): Promise<number | undefined> {
  await tx`SELECT 1 FROM students WHERE id = ${studentId} FOR UPDATE`;
  const [link] = await tx`SELECT parent_user_id FROM guardian_links WHERE student_id = ${studentId} LIMIT 1`;
  return link?.parent_user_id;
}

export async function hasParent(studentId: number) {
  const rows = await sql`SELECT 1 FROM guardian_links WHERE student_id = ${studentId}`;
  return rows.length > 0;
}

// Returns undefined if the child already has a parent.
export async function assignChild(parentId: string, studentId: number, relationship: string) {
  return await sql.begin(async (tx) => {
    if (await getLinkedParent(tx, studentId)) return undefined;
    const [parent] = await tx`
      INSERT INTO guardian_links (parent_user_id, student_id, relationship)
      VALUES (${parentId}, ${studentId}, ${relationship})
      RETURNING id, parent_user_id AS user_id, student_id, relationship
    `;
    return parent;
  });
}

// Takes a parent without children off the school. Their account stays. Returns
// undefined if they didn't join the school, or still have a child there.
export async function leaveSchoolAsParent(schoolId: string, userId: string) {
  const [left] = await sql`
    DELETE FROM invitations
    WHERE school_id::text = ${schoolId} AND accepted_by::text = ${userId} AND role = 'parent'
      AND NOT EXISTS (
        SELECT 1 FROM guardian_links l JOIN school_enrollments e ON e.student_id = l.student_id
        WHERE l.parent_user_id::text = ${userId} AND e.school_id::text = ${schoolId} AND e.ended_on IS NULL
      )
    RETURNING id
  `;
  return left;
}

// The code works once, for 7 days. Each student has one row: the first code is
// inserted, and a new code replaces the old one, which stops working.
export async function saveClaimCode(studentId: number, codeHash: string) {
  return await sql.begin(async (tx) => {
    // Lock the student, so two requests at once can't create two codes.
    await tx`SELECT 1 FROM students WHERE id = ${studentId} FOR UPDATE`;
    const [updated] = await tx`
      UPDATE student_claim_codes
      SET code_hash = ${codeHash}, expires_at = now() + interval '7 days', used_by = NULL
      WHERE id = (SELECT max(id) FROM student_claim_codes WHERE student_id = ${studentId})
      RETURNING expires_at
    `;
    if (updated) return updated;

    const [created] = await tx`
      INSERT INTO student_claim_codes (student_id, code_hash, expires_at)
      VALUES (${studentId}, ${codeHash}, now() + interval '7 days')
      RETURNING expires_at
    `;
    return created;
  });
}

// Uses up the code and links the parent to the student. Returns { student } or { error }.
// If the child already has a parent, the code stays unused.
export async function claimStudent(parentId: number, codeHash: string, relationship: string) {
  return await sql.begin(async (tx) => {
    const [code] = await tx`
      SELECT id, student_id FROM student_claim_codes
      WHERE code_hash = ${codeHash} AND used_by IS NULL AND expires_at > now()
      FOR UPDATE
    `;
    if (!code) return { error: "This code is wrong, already used or expired" };

    const linkedId = await getLinkedParent(tx, code.student_id);
    if (linkedId === parentId) return { error: "You are already linked to this child" };
    if (linkedId) return { error: "This child is already linked to another parent. Please ask the school" };

    await tx`UPDATE student_claim_codes SET used_by = ${parentId} WHERE id = ${code.id}`;
    await tx`
      INSERT INTO guardian_links (parent_user_id, student_id, relationship)
      VALUES (${parentId}, ${code.student_id}, ${relationship})
    `;
    const [student] = await tx`SELECT id, full_name FROM students WHERE id = ${code.student_id}`;
    return { student };
  });
}

// Returns undefined if this parent isn't linked to the student.
export async function updateParent(studentId: string, parentId: string, relationship: string) {
  const [parent] = await sql`
    UPDATE guardian_links SET relationship = ${relationship}
    WHERE student_id::text = ${studentId} AND parent_user_id::text = ${parentId}
    RETURNING id, parent_user_id AS user_id, student_id, relationship
  `;
  return parent;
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
