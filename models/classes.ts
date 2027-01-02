import sql from "../db.js";
import type { AuthUser } from "../types/interface.js";
import { schoolVisibleTo } from "./access.js";

// The filters come from the URL, so they are compared as text: they may not be numbers.
export async function getClasses(
  user: AuthUser,
  filters: { school_id?: string; academic_year_id?: string; teacher_id?: string },
) {
  return await sql`
    SELECT c.id, c.school_id, c.academic_year_id, c.grade_id, c.name,
      s.name AS school_name, y.name AS academic_year_name, g.name AS grade_name,
      (
        SELECT string_agg(u.full_name, ', ' ORDER BY u.full_name)
        FROM class_teachers t JOIN users u ON u.id = t.user_id
        WHERE t.class_id = c.id
      ) AS teacher_names,
      (
        SELECT count(*)::int FROM class_enrollments e
        WHERE e.class_id = c.id AND e.ended_on IS NULL
      ) AS student_count,
      ARRAY(
        SELECT json_build_object('name', sub.name, 'teacher_id', cs.teacher_id)
        FROM class_subjects cs
        JOIN syllabuses sy ON sy.id = cs.syllabus_id
        JOIN subjects sub ON sub.id = sy.subject_id
        WHERE cs.class_id = c.id
        ORDER BY sub.name
      ) AS subjects
    FROM classes c
    JOIN schools s ON s.id = c.school_id
    JOIN academic_years y ON y.id = c.academic_year_id
    JOIN grades g ON g.id = c.grade_id
    WHERE ${schoolVisibleTo(user)}
      ${filters.school_id ? sql`AND c.school_id::text = ${filters.school_id}` : sql``}
      ${filters.academic_year_id ? sql`AND c.academic_year_id::text = ${filters.academic_year_id}` : sql``}
      ${filters.teacher_id ? sql`AND EXISTS (SELECT 1 FROM class_teachers t WHERE t.class_id = c.id AND t.user_id::text = ${filters.teacher_id})` : sql``}
    ORDER BY s.name, y.starts_on DESC, g.sort_order, c.name
  `;
}

export async function getClassById(id: string) {
  const [found] = await sql`
    SELECT c.id, c.school_id, c.academic_year_id, c.grade_id, c.name,
      s.name AS school_name, y.name AS academic_year_name, g.name AS grade_name
    FROM classes c
    JOIN schools s ON s.id = c.school_id
    JOIN academic_years y ON y.id = c.academic_year_id
    JOIN grades g ON g.id = c.grade_id
    WHERE c.id::text = ${id}
  `;
  return found;
}

export async function gradeExists(gradeId: number) {
  const rows = await sql`SELECT 1 FROM grades WHERE id = ${gradeId}`;
  return rows.length > 0;
}

// Takes the school from the academic year. Returns undefined if the year doesn't exist.
export async function createClass(academicYearId: number, gradeId: number, name: string) {
  const [created] = await sql`
    INSERT INTO classes (school_id, academic_year_id, grade_id, name)
    SELECT school_id, id, ${gradeId}::int, ${name}
    FROM academic_years WHERE id = ${academicYearId}
    RETURNING id, school_id, academic_year_id, grade_id, name
  `;
  return created;
}

// Returns undefined if the class doesn't exist.
export async function updateClass(id: string, gradeId: number, name: string) {
  const [updated] = await sql`
    UPDATE classes SET grade_id = ${gradeId}, name = ${name}
    WHERE id::text = ${id}
    RETURNING id, school_id, academic_year_id, grade_id, name
  `;
  return updated;
}

// Also removes its teachers from the class. Returns undefined, and deletes
// nothing, if the class has or had students.
export async function deleteClass(id: number) {
  const [deleted] = await sql`
    DELETE FROM classes
    WHERE id = ${id} AND NOT EXISTS (SELECT 1 FROM class_enrollments WHERE class_id = ${id})
    RETURNING id
  `;
  return deleted;
}

// No emails here, because students and parents can see this list.
export async function getClassTeachers(classId: number) {
  return await sql`
    SELECT u.id, u.full_name
    FROM class_teachers t JOIN users u ON u.id = t.user_id
    WHERE t.class_id = ${classId}
    ORDER BY u.full_name
  `;
}

// A school admin can teach too. Returns undefined if the school has no active
// teacher or school admin with this id.
export async function addClassTeacher(classId: number, userId: number) {
  const [added] = await sql`
    INSERT INTO class_teachers (class_id, user_id)
    SELECT c.id, u.id
    FROM classes c
    JOIN school_memberships m ON m.school_id = c.school_id AND m.ended_at IS NULL
    JOIN users u ON u.id = m.user_id
    WHERE c.id = ${classId} AND u.id = ${userId}
      AND u.platform_role IN ('teacher', 'school_admin') AND u.status = 'active'
    RETURNING class_id, user_id
  `;
  return added;
}

// Returns undefined if this teacher isn't in the class.
export async function removeClassTeacher(classId: string, userId: string) {
  const [removed] = await sql`
    DELETE FROM class_teachers
    WHERE class_id::text = ${classId} AND user_id::text = ${userId}
    RETURNING user_id
  `;
  return removed;
}
