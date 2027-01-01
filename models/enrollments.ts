import type { TransactionSql } from "postgres";
import sql from "../db.js";
import type { AuthUser } from "../types/interface.js";
import { placeVisibleTo } from "./access.js";

// An enrollment without ended_on is current. Ended ones are kept as history.

// ----- Schools -----

export async function getSchoolStudents(schoolId: number) {
  return await sql`
    SELECT s.id, s.full_name, s.birth_year, s.grade_id, g.name AS grade_name, s.school_name,
      e.student_number, e.started_on::text,
      ARRAY(
        SELECT json_build_object('id', c.id, 'name', c.name, 'academic_year_id', c.academic_year_id)
        FROM class_enrollments ce JOIN classes c ON c.id = ce.class_id
        WHERE ce.student_id = s.id AND ce.ended_on IS NULL AND c.school_id = e.school_id
      ) AS classes
    FROM school_enrollments e
    JOIN students s ON s.id = e.student_id
    JOIN grades g ON g.id = s.grade_id
    WHERE e.school_id = ${schoolId} AND e.ended_on IS NULL
    ORDER BY s.full_name, s.id
  `;
}

// The next free number in the school: S-001, S-002 and so on. The update locks the
// school until the transaction ends, so two students can't get the same number.
export async function createStudentNumber(tx: TransactionSql, schoolId: number) {
  while (true) {
    const [school] = await tx`
      UPDATE schools SET last_student_number = last_student_number + 1
      WHERE id = ${schoolId}
      RETURNING last_student_number
    `;
    const number = `S-${String(school.last_student_number).padStart(3, "0")}`;
    // An admin may have typed this number already.
    const used = await tx`
      SELECT 1 FROM school_enrollments
      WHERE school_id = ${schoolId} AND lower(student_number) = lower(${number})
    `;
    if (used.length === 0) return number;
  }
}

export async function isInSchool(schoolId: number, studentId: number) {
  const rows = await sql`
    SELECT 1 FROM school_enrollments
    WHERE school_id = ${schoolId} AND student_id = ${studentId} AND ended_on IS NULL
  `;
  return rows.length > 0;
}

// Returns undefined if the student is already in the school.
export async function enrollInSchool(schoolId: number, studentId: number, studentNumber?: string) {
  return await sql.begin(async (tx) => {
    // Lock the student, so two requests at once can't enroll them twice.
    await tx`SELECT 1 FROM students WHERE id = ${studentId} FOR UPDATE`;
    const number = studentNumber ?? (await createStudentNumber(tx, schoolId));
    const [enrollment] = await tx`
      INSERT INTO school_enrollments (school_id, student_id, student_number)
      SELECT ${schoolId}::int, ${studentId}::int, ${number}
      WHERE NOT EXISTS (
        SELECT 1 FROM school_enrollments
        WHERE school_id = ${schoolId} AND student_id = ${studentId} AND ended_on IS NULL
      )
      RETURNING id, school_id, student_id, student_number, started_on::text
    `;
    return enrollment;
  });
}

// Also ends the student's classes in this school. Returns undefined if they aren't in it.
export async function leaveSchool(schoolId: string, studentId: string) {
  return await sql.begin(async (tx) => {
    const [ended] = await tx`
      UPDATE school_enrollments SET ended_on = CURRENT_DATE
      WHERE school_id::text = ${schoolId} AND student_id::text = ${studentId} AND ended_on IS NULL
      RETURNING id
    `;
    if (!ended) return undefined;

    await tx`
      UPDATE class_enrollments SET ended_on = CURRENT_DATE
      WHERE student_id::text = ${studentId} AND ended_on IS NULL
        AND class_id IN (SELECT id FROM classes WHERE school_id::text = ${schoolId})
    `;
    return ended;
  });
}

// ----- Classes -----

export async function getClassStudents(classId: number) {
  return await sql`
    SELECT s.id, s.full_name, se.student_number, e.started_on::text
    FROM class_enrollments e
    JOIN students s ON s.id = e.student_id
    JOIN classes c ON c.id = e.class_id
    LEFT JOIN school_enrollments se
      ON se.student_id = s.id AND se.school_id = c.school_id AND se.ended_on IS NULL
    WHERE e.class_id = ${classId} AND e.ended_on IS NULL
    ORDER BY s.full_name, s.id
  `;
}

export async function isClassTeacher(classId: number, userId: number) {
  const rows = await sql`
    SELECT 1 FROM class_teachers WHERE class_id = ${classId} AND user_id = ${userId}
  `;
  return rows.length > 0;
}

// A student can only be in one class per academic year.
// Returns { enrollment }, or { current } with the class they are already in.
export async function enrollInClass(classId: number, academicYearId: number, studentId: number) {
  return await sql.begin(async (tx) => {
    // Lock the student, so two requests at once can't enroll them twice.
    await tx`SELECT 1 FROM students WHERE id = ${studentId} FOR UPDATE`;
    const [current] = await tx`
      SELECT c.id, c.name FROM class_enrollments e JOIN classes c ON c.id = e.class_id
      WHERE e.student_id = ${studentId} AND e.ended_on IS NULL AND c.academic_year_id = ${academicYearId}
    `;
    if (current) return { current };
    const [enrollment] = await tx`
      INSERT INTO class_enrollments (class_id, student_id)
      VALUES (${classId}, ${studentId})
      RETURNING id, class_id, student_id, started_on::text
    `;
    return { enrollment };
  });
}

// Returns undefined if the student isn't in the class.
export async function leaveClass(classId: string, studentId: string) {
  const [ended] = await sql`
    UPDATE class_enrollments SET ended_on = CURRENT_DATE
    WHERE class_id::text = ${classId} AND student_id::text = ${studentId} AND ended_on IS NULL
    RETURNING id
  `;
  return ended;
}

// ----- Students -----

// The schools and classes a student is in now. School staff see only their own schools.
export async function getStudentPlaces(studentId: number, user: AuthUser) {
  const schools = await sql`
    SELECT s.id, s.name, place.student_number, place.started_on::text
    FROM school_enrollments place JOIN schools s ON s.id = place.school_id
    WHERE place.student_id = ${studentId} AND place.ended_on IS NULL AND ${placeVisibleTo(user)} ORDER BY s.name
  `;
  const classes = await sql`
    SELECT place.id, place.name, place.school_id, y.name AS academic_year_name, e.started_on::text
    FROM class_enrollments e
    JOIN classes place ON place.id = e.class_id
    JOIN academic_years y ON y.id = place.academic_year_id
    WHERE e.student_id = ${studentId} AND e.ended_on IS NULL AND ${placeVisibleTo(user)} ORDER BY place.name
  `;
  return { schools, classes };
}
