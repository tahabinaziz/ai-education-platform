import sql from "../db.js";
import type { AuthUser } from "../types/interface.js";

// MULTI-TENANCY: each school is a tenant. These rules decide who can reach a
// school's data, so every route that uses a school's data must use one of them.

// Can this user manage this school? Platform admins manage every school, and
// school admins only their own, while it is active. schoolId may come straight
// from a request, so it is compared as text. No school means no permission.
export async function managesSchool(user: AuthUser, schoolId: unknown) {
  if (user.platform_role === "platform_admin") return true;
  if (schoolId === undefined || schoolId === null) return false;
  const rows = await sql`
    SELECT 1 FROM school_memberships m JOIN schools s ON s.id = m.school_id
    WHERE m.user_id = ${user.id} AND m.role = 'school_admin' AND m.ended_at IS NULL
      AND s.status = 'active' AND s.id::text = ${String(schoolId)}
  `;
  return rows.length > 0;
}

// The active schools this user is a school admin of.
export async function getManagedSchoolIds(user: AuthUser): Promise<number[]> {
  const rows = await sql`
    SELECT s.id FROM school_memberships m JOIN schools s ON s.id = m.school_id
    WHERE m.user_id = ${user.id} AND m.role = 'school_admin' AND m.ended_at IS NULL
      AND s.status = 'active'
  `;
  return rows.map((row) => row.id);
}

// Can this user manage this student? School admins can while the student is in their school.
export async function managesStudent(user: AuthUser, studentId: string) {
  if (user.platform_role === "platform_admin") return true;
  const rows = await sql`
    SELECT 1 FROM students s
    WHERE s.id::text = ${studentId} AND ${inManagedSchool(user)}
  `;
  return rows.length > 0;
}

// For queries with students as s: is the student in a school this user is a school admin of?
export function inManagedSchool(user: AuthUser) {
  return sql`EXISTS (
    SELECT 1 FROM school_enrollments e
    JOIN schools sc ON sc.id = e.school_id
    JOIN school_memberships m ON m.school_id = e.school_id
    WHERE e.student_id = s.id AND e.ended_on IS NULL AND sc.status = 'active'
      AND m.user_id = ${user.id} AND m.role = 'school_admin' AND m.ended_at IS NULL
  )`;
}

// For queries on a student's schools or classes, as place: which of them may
// this user see? Platform admins and parents see all, school staff only their own schools.
export function placeVisibleTo(user: AuthUser) {
  if (user.platform_role === "platform_admin" || user.platform_role === "parent") return sql`true`;
  return sql`EXISTS (
    SELECT 1 FROM school_memberships m
    WHERE m.school_id = place.school_id AND m.user_id = ${user.id} AND m.ended_at IS NULL
  )`;
}

// For queries with schools as s: may this user see the school, its years and
// its classes? Its members can, and the parents of its students.
export function schoolVisibleTo(user: AuthUser) {
  if (user.platform_role === "platform_admin") return sql`true`;
  return sql`(s.status = 'active' AND (
    EXISTS (
      SELECT 1 FROM school_memberships m
      WHERE m.school_id = s.id AND m.user_id = ${user.id} AND m.ended_at IS NULL
    )
    OR EXISTS (
      SELECT 1 FROM school_enrollments e
      JOIN guardian_links l ON l.student_id = e.student_id
      WHERE e.school_id = s.id AND e.ended_on IS NULL AND l.parent_user_id = ${user.id}
    )
  ))`;
}

// For queries with curricula as c: may this user see the curriculum, its grades and
// its syllabuses? Platform admins see all, others only those of the schools they can see.
export function curriculumVisibleTo(user: AuthUser) {
  if (user.platform_role === "platform_admin") return sql`true`;
  return sql`EXISTS (SELECT 1 FROM schools s WHERE s.curriculum_id = c.id AND ${schoolVisibleTo(user)})`;
}

export async function canSeeCurriculum(user: AuthUser, curriculumId: number) {
  const rows = await sql`SELECT 1 FROM curricula c WHERE c.id = ${curriculumId} AND ${curriculumVisibleTo(user)}`;
  return rows.length > 0;
}

export async function canSeeSchool(user: AuthUser, schoolId: number) {
  const rows = await sql`SELECT 1 FROM schools s WHERE s.id = ${schoolId} AND ${schoolVisibleTo(user)}`;
  return rows.length > 0;
}
