import type { z } from "zod";
import sql from "../db.js";
import type { createSyllabusSchema, createUnitSchema, updateUnitSchema } from "../schemas/syllabuses.js";
import type { AuthUser } from "../types/interface.js";
import { curriculumVisibleTo } from "./access.js";

type SyllabusInput = z.infer<typeof createSyllabusSchema>;

// Platform admins get every syllabus. Others get those of their own schools' curricula, without drafts.
export async function getSyllabuses(user: AuthUser) {
  return await sql`
    SELECT s.id, s.curriculum_version_id, s.grade_id, s.subject_id, s.subject_code, s.language, s.status,
      c.id AS curriculum_id, c.name AS curriculum_name, v.label AS version_label, g.name AS grade_name, sub.name AS subject_name
    FROM syllabuses s
    JOIN curriculum_versions v ON v.id = s.curriculum_version_id
    JOIN curricula c ON c.id = v.curriculum_id
    JOIN grades g ON g.id = s.grade_id
    JOIN subjects sub ON sub.id = s.subject_id
    WHERE ${curriculumVisibleTo(user)}
      ${user.platform_role === "platform_admin" ? sql`` : sql`AND s.status <> 'draft'`}
    ORDER BY c.name, g.sort_order, sub.name
  `;
}

// id comes from the URL, so it is compared as text: it may not be a number.
export async function getSyllabusById(id: string) {
  const [syllabus] = await sql`
    SELECT s.id, s.curriculum_version_id, s.grade_id, s.subject_id, s.subject_code, s.language, s.status,
      c.id AS curriculum_id, c.name AS curriculum_name, v.label AS version_label, g.name AS grade_name, sub.name AS subject_name
    FROM syllabuses s
    JOIN curriculum_versions v ON v.id = s.curriculum_version_id
    JOIN curricula c ON c.id = v.curriculum_id
    JOIN grades g ON g.id = s.grade_id
    JOIN subjects sub ON sub.id = s.subject_id
    WHERE s.id::text = ${id}
  `;
  return syllabus;
}

// Which curriculum the version and the grade belong to (null if they don't exist).
export async function getSyllabusLinks(versionId: number, gradeId: number, subjectId: number) {
  const [links] = await sql`
    SELECT
      (SELECT curriculum_id FROM curriculum_versions WHERE id = ${versionId}) AS version_curriculum_id,
      (SELECT curriculum_id FROM grades WHERE id = ${gradeId}) AS grade_curriculum_id,
      EXISTS (SELECT 1 FROM subjects WHERE id = ${subjectId}) AS subject_exists
  `;
  return links;
}

export async function createSyllabus(input: SyllabusInput) {
  const [syllabus] = await sql`
    INSERT INTO syllabuses (curriculum_version_id, grade_id, subject_id, subject_code, language, status)
    VALUES (
      ${input.curriculum_version_id}, ${input.grade_id}, ${input.subject_id},
      ${input.subject_code ?? null}, ${input.language}, ${input.status}
    )
    RETURNING id, curriculum_version_id, grade_id, subject_id, subject_code, language, status
  `;
  return syllabus;
}

// Returns undefined if the syllabus doesn't exist.
export async function updateSyllabus(id: string, input: SyllabusInput) {
  const [syllabus] = await sql`
    UPDATE syllabuses SET
      curriculum_version_id = ${input.curriculum_version_id},
      grade_id = ${input.grade_id},
      subject_id = ${input.subject_id},
      subject_code = ${input.subject_code ?? null},
      language = ${input.language},
      status = ${input.status}
    WHERE id::text = ${id}
    RETURNING id, curriculum_version_id, grade_id, subject_id, subject_code, language, status
  `;
  return syllabus;
}

// Also deletes its units. Returns undefined if the syllabus doesn't exist.
export async function deleteSyllabus(id: string) {
  const [syllabus] = await sql`DELETE FROM syllabuses WHERE id::text = ${id} RETURNING id`;
  return syllabus;
}

export async function getUnits(syllabusId: number) {
  return await sql`
    SELECT id, parent_unit_id, kind, title, sort_order
    FROM syllabus_units
    WHERE syllabus_id = ${syllabusId}
    ORDER BY sort_order, id
  `;
}

// Only finds units inside this syllabus. The ids may come from the URL, so they are compared as text.
export async function getUnit(syllabusId: number | string, unitId: number | string) {
  const [unit] = await sql`
    SELECT id, kind FROM syllabus_units
    WHERE id::text = ${String(unitId)} AND syllabus_id::text = ${String(syllabusId)}
  `;
  return unit;
}

export async function createUnit(syllabusId: number, input: z.infer<typeof createUnitSchema>) {
  const [unit] = await sql`
    INSERT INTO syllabus_units (syllabus_id, parent_unit_id, kind, title, sort_order)
    VALUES (${syllabusId}, ${input.parent_unit_id ?? null}, ${input.kind}, ${input.title}, ${input.sort_order})
    RETURNING id, syllabus_id, parent_unit_id, kind, title, sort_order
  `;
  return unit;
}

// The kind never changes, because the units inside this one depend on it.
export async function updateUnit(id: number, input: z.infer<typeof updateUnitSchema>) {
  const [unit] = await sql`
    UPDATE syllabus_units SET
      parent_unit_id = ${input.parent_unit_id ?? null},
      title = ${input.title},
      sort_order = ${input.sort_order}
    WHERE id = ${id}
    RETURNING id, syllabus_id, parent_unit_id, kind, title, sort_order
  `;
  return unit;
}

// Also deletes the units inside it, and their learning objectives.
export async function deleteUnit(id: number) {
  await sql`DELETE FROM syllabus_units WHERE id = ${id}`;
}
