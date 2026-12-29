import type { TransactionSql } from "postgres";
import sql from "../db.js";

// What a class studies: a shared syllabus, and the teacher who teaches it there.
// The database clears the teacher when they are removed from the class.

export async function getClassSubjects(classId: number) {
  return await sql`
    SELECT cs.syllabus_id, sub.id AS subject_id, sub.name AS subject_name,
      c.name AS curriculum_name, v.label AS version_label, s.language,
      cs.teacher_id, u.full_name AS teacher_name
    FROM class_subjects cs
    JOIN syllabuses s ON s.id = cs.syllabus_id
    JOIN subjects sub ON sub.id = s.subject_id
    JOIN curriculum_versions v ON v.id = s.curriculum_version_id
    JOIN curricula c ON c.id = v.curriculum_id
    LEFT JOIN users u ON u.id = cs.teacher_id
    WHERE cs.class_id = ${classId}
    ORDER BY sub.name, s.id
  `;
}

export async function hasSubjects(classId: number) {
  const rows = await sql`SELECT 1 FROM class_subjects WHERE class_id = ${classId} LIMIT 1`;
  return rows.length > 0;
}

export async function isSyllabusInUse(syllabusId: number) {
  const rows = await sql`SELECT 1 FROM class_subjects WHERE syllabus_id = ${syllabusId} LIMIT 1`;
  return rows.length > 0;
}

// Is this user an active teacher or school admin of the school?
export async function canTeachIn(schoolId: number, userId: number) {
  const rows = await sql`
    SELECT 1 FROM school_memberships m JOIN users u ON u.id = m.user_id
    WHERE m.school_id = ${schoolId} AND u.id = ${userId} AND m.ended_at IS NULL
      AND u.platform_role IN ('teacher', 'school_admin') AND u.status = 'active'
  `;
  return rows.length > 0;
}

// Someone who teaches a subject is also one of the class's teachers, so they can see its students.
async function addToClassTeachers(tx: TransactionSql, classId: number, teacherId: number | null) {
  if (teacherId === null) return;
  await tx`
    INSERT INTO class_teachers (class_id, user_id) VALUES (${classId}, ${teacherId})
    ON CONFLICT DO NOTHING
  `;
}

export async function addClassSubject(classId: number, syllabusId: number, teacherId: number | null) {
  return await sql.begin(async (tx) => {
    await addToClassTeachers(tx, classId, teacherId);
    const [subject] = await tx`
      INSERT INTO class_subjects (class_id, syllabus_id, teacher_id)
      VALUES (${classId}, ${syllabusId}, ${teacherId})
      RETURNING class_id, syllabus_id, teacher_id
    `;
    return subject;
  });
}

export async function isClassSubject(classId: number, syllabusId: string) {
  const rows = await sql`
    SELECT 1 FROM class_subjects WHERE class_id = ${classId} AND syllabus_id::text = ${syllabusId}
  `;
  return rows.length > 0;
}

// The previous teacher stays in the class, because they may teach another subject there.
export async function changeSubjectTeacher(classId: number, syllabusId: string, teacherId: number | null) {
  return await sql.begin(async (tx) => {
    await addToClassTeachers(tx, classId, teacherId);
    const [subject] = await tx`
      UPDATE class_subjects SET teacher_id = ${teacherId}
      WHERE class_id = ${classId} AND syllabus_id::text = ${syllabusId}
      RETURNING class_id, syllabus_id, teacher_id
    `;
    return subject;
  });
}

// The syllabus and the teacher stay. Returns undefined if the class doesn't have this subject.
export async function removeClassSubject(classId: string, syllabusId: string) {
  const [removed] = await sql`
    DELETE FROM class_subjects
    WHERE class_id::text = ${classId} AND syllabus_id::text = ${syllabusId}
    RETURNING syllabus_id
  `;
  return removed;
}
