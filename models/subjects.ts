import sql from "../db.js";

export async function getSubjects() {
  return await sql`SELECT id, code, name FROM subjects ORDER BY name`;
}

// id comes from the URL, so it is compared as text: it may not be a number.
export async function getSubjectById(id: string) {
  const [subject] = await sql`SELECT id, code, name FROM subjects WHERE id::text = ${id}`;
  return subject;
}

export async function createSubject(code: string, name: string) {
  const [subject] = await sql`
    INSERT INTO subjects (code, name)
    VALUES (${code}, ${name})
    RETURNING id, code, name
  `;
  return subject;
}

// Returns undefined if the subject doesn't exist.
export async function updateSubject(id: string, code: string, name: string) {
  const [subject] = await sql`
    UPDATE subjects SET code = ${code}, name = ${name}
    WHERE id::text = ${id}
    RETURNING id, code, name
  `;
  return subject;
}

// Returns undefined if the subject doesn't exist.
export async function deleteSubject(id: string) {
  const [subject] = await sql`DELETE FROM subjects WHERE id::text = ${id} RETURNING id`;
  return subject;
}
