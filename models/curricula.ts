import sql from "../db.js";

export async function getCurricula() {
  return await sql`
    SELECT id, code, name, education_system
    FROM curricula
    ORDER BY name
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
