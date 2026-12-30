import type { z } from "zod";
import sql from "../db.js";
import type { createSchoolSchema } from "../schemas/schools.js";
import type { AuthUser } from "../types/interface.js";
import { schoolVisibleTo } from "./access.js";

type SchoolInput = z.infer<typeof createSchoolSchema>;

// Platform admins get every school. Others get only their own active schools.
export async function getSchools(user: AuthUser) {
  return await sql`
    SELECT s.id, s.name, s.country_code, s.timezone, s.status, s.curriculum_id, c.name AS curriculum_name
    FROM schools s LEFT JOIN curricula c ON c.id = s.curriculum_id
    WHERE ${schoolVisibleTo(user)}
    ORDER BY s.name, s.id
  `;
}

// id comes from the URL, so it is compared as text: it may not be a number.
export async function getSchoolById(id: string) {
  const [school] = await sql`
    SELECT s.id, s.name, s.country_code, s.timezone, s.status, s.curriculum_id, c.name AS curriculum_name
    FROM schools s LEFT JOIN curricula c ON c.id = s.curriculum_id
    WHERE s.id::text = ${id}
  `;
  return school;
}

export async function createSchool(input: SchoolInput) {
  const [school] = await sql`
    INSERT INTO schools (name, country_code, timezone, status, curriculum_id)
    VALUES (${input.name}, ${input.country_code}, ${input.timezone}, ${input.status}, ${input.curriculum_id})
    RETURNING id, name, country_code, timezone, status, curriculum_id
  `;
  return school;
}

// Returns undefined if the school doesn't exist.
export async function updateSchool(id: string, input: SchoolInput) {
  const [school] = await sql`
    UPDATE schools SET
      name = ${input.name},
      country_code = ${input.country_code},
      timezone = ${input.timezone},
      status = ${input.status},
      curriculum_id = ${input.curriculum_id}
    WHERE id::text = ${id}
    RETURNING id, name, country_code, timezone, status, curriculum_id
  `;
  return school;
}

// Does the school have classes or current students with a grade from another curriculum?
export async function hasOtherGrades(schoolId: string, curriculumId: number) {
  const rows = await sql`
    SELECT 1 FROM grades g
    WHERE g.curriculum_id <> ${curriculumId} AND (
      EXISTS (SELECT 1 FROM classes WHERE grade_id = g.id AND school_id::text = ${schoolId})
      OR EXISTS (
        SELECT 1 FROM students st JOIN school_enrollments e ON e.student_id = st.id
        WHERE st.grade_id = g.id AND e.school_id::text = ${schoolId} AND e.ended_on IS NULL
      )
    )
    LIMIT 1
  `;
  return rows.length > 0;
}

// Why this grade can't be used in this school, if it can't.
export async function findGradeError(schoolId: number, gradeId: number) {
  const [links] = await sql`
    SELECT
      (SELECT curriculum_id FROM schools WHERE id = ${schoolId}) AS school_curriculum_id,
      (SELECT curriculum_id FROM grades WHERE id = ${gradeId}) AS grade_curriculum_id
  `;
  if (!links.grade_curriculum_id) return { status: 404, error: "Grade not found" };
  if (!links.school_curriculum_id) return { status: 400, error: "This school has no curriculum yet" };
  if (links.school_curriculum_id !== links.grade_curriculum_id) {
    return { status: 400, error: "This grade isn't in the school's curriculum" };
  }
}

// Returns undefined, and deletes nothing, if the school still has any data.
export async function deleteSchool(id: number) {
  const [school] = await sql`
    DELETE FROM schools
    WHERE id = ${id}
      AND NOT EXISTS (SELECT 1 FROM academic_years WHERE school_id = ${id})
      AND NOT EXISTS (SELECT 1 FROM classes WHERE school_id = ${id})
      AND NOT EXISTS (SELECT 1 FROM school_memberships WHERE school_id = ${id})
      AND NOT EXISTS (SELECT 1 FROM school_enrollments WHERE school_id = ${id})
      AND NOT EXISTS (SELECT 1 FROM invitations WHERE school_id = ${id})
    RETURNING id
  `;
  return school;
}
