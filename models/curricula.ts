import type { z } from "zod";
import sql from "../db.js";
import type { createVersionSchema, updateGradeSchema, updateVersionSchema } from "../schemas/curricula.js";
import type { AuthUser } from "../types/interface.js";
import { curriculumVisibleTo } from "./access.js";

// Platform admins get every curriculum. Others get only those of their own schools.
export async function getCurricula(user: AuthUser) {
  return await sql`
    SELECT c.id, c.code, c.name, c.education_system
    FROM curricula c
    WHERE ${curriculumVisibleTo(user)}
    ORDER BY c.name
  `;
}

// id comes from the URL, so it is compared as text: it may not be a number.
export async function getCurriculumById(id: string) {
  const [curriculum] = await sql`
    SELECT id, code, name, education_system
    FROM curricula
    WHERE id::text = ${id}
  `;
  return curriculum;
}

export async function createCurriculum(code: string, name: string, education_system?: string) {
  const [curriculum] = await sql`
    INSERT INTO curricula (code, name, education_system)
    VALUES (${code}, ${name}, ${education_system ?? null})
    RETURNING id, code, name, education_system
  `;
  return curriculum;
}

// Returns undefined if the curriculum doesn't exist.
export async function updateCurriculum(id: string, code: string, name: string, education_system?: string) {
  const [curriculum] = await sql`
    UPDATE curricula
    SET code = ${code}, name = ${name}, education_system = ${education_system ?? null}
    WHERE id::text = ${id}
    RETURNING id, code, name, education_system
  `;
  return curriculum;
}

// Also deletes its grades and versions. Returns undefined, and deletes nothing,
// if the curriculum still has syllabuses.
export async function deleteCurriculum(id: number) {
  const [curriculum] = await sql`
    DELETE FROM curricula
    WHERE id = ${id} AND NOT EXISTS (
      SELECT 1 FROM syllabuses s
      JOIN curriculum_versions v ON v.id = s.curriculum_version_id
      WHERE v.curriculum_id = ${id}
    )
    RETURNING id
  `;
  return curriculum;
}

// The dates are returned as text, such as 2027-01-01.
export async function getVersions(curriculumId: number) {
  return await sql`
    SELECT id, label, valid_from::text, valid_to::text, status
    FROM curriculum_versions
    WHERE curriculum_id = ${curriculumId}
    ORDER BY curriculum_versions.valid_from DESC, id DESC
  `;
}

export async function createVersion(curriculumId: number, input: z.infer<typeof createVersionSchema>) {
  const [version] = await sql`
    INSERT INTO curriculum_versions (curriculum_id, label, valid_from, valid_to, status)
    VALUES (${curriculumId}, ${input.label}, ${input.valid_from}, ${input.valid_to ?? null}, ${input.status})
    RETURNING id, curriculum_id, label, valid_from::text, valid_to::text, status
  `;
  return version;
}

// Returns undefined if the curriculum has no such version.
export async function updateVersion(
  curriculumId: string,
  versionId: string,
  input: z.infer<typeof updateVersionSchema>,
) {
  const [version] = await sql`
    UPDATE curriculum_versions
    SET label = ${input.label}, valid_from = ${input.valid_from}, valid_to = ${input.valid_to ?? null}, status = ${input.status}
    WHERE id::text = ${versionId} AND curriculum_id::text = ${curriculumId}
    RETURNING id, curriculum_id, label, valid_from::text, valid_to::text, status
  `;
  return version;
}

export async function getVersion(curriculumId: string, versionId: string) {
  const [version] = await sql`
    SELECT id FROM curriculum_versions WHERE id::text = ${versionId} AND curriculum_id::text = ${curriculumId}
  `;
  return version;
}

// Returns undefined, and deletes nothing, if the version has syllabuses: they would
// be deleted with it.
export async function deleteVersion(id: number) {
  const [version] = await sql`
    DELETE FROM curriculum_versions
    WHERE id = ${id} AND NOT EXISTS (SELECT 1 FROM syllabuses WHERE curriculum_version_id = ${id})
    RETURNING id
  `;
  return version;
}

export async function getGrades(curriculumId: number) {
  return await sql`
    SELECT id, code, name, sort_order
    FROM grades
    WHERE curriculum_id = ${curriculumId}
    ORDER BY sort_order, name
  `;
}

export async function createGrade(curriculumId: number, code: string, name: string, sortOrder: number) {
  const [grade] = await sql`
    INSERT INTO grades (curriculum_id, code, name, sort_order)
    VALUES (${curriculumId}, ${code}, ${name}, ${sortOrder})
    RETURNING id, curriculum_id, code, name, sort_order
  `;
  return grade;
}

// Only finds grades of this curriculum. Returns undefined if there is none with this id.
export async function updateGrade(
  curriculumId: string,
  gradeId: string,
  input: z.infer<typeof updateGradeSchema>,
) {
  const [grade] = await sql`
    UPDATE grades
    SET code = ${input.code}, name = ${input.name}, sort_order = ${input.sort_order}
    WHERE id::text = ${gradeId} AND curriculum_id::text = ${curriculumId}
    RETURNING id, curriculum_id, code, name, sort_order
  `;
  return grade;
}

export async function getGrade(curriculumId: string, gradeId: string) {
  const [grade] = await sql`
    SELECT id FROM grades WHERE id::text = ${gradeId} AND curriculum_id::text = ${curriculumId}
  `;
  return grade;
}

// Returns undefined, and deletes nothing, if the grade has syllabuses: they would
// be deleted with it. Classes and students cause a database error instead.
export async function deleteGrade(id: number) {
  const [grade] = await sql`
    DELETE FROM grades
    WHERE id = ${id} AND NOT EXISTS (SELECT 1 FROM syllabuses WHERE grade_id = ${id})
    RETURNING id
  `;
  return grade;
}
