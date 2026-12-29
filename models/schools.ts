import type { z } from "zod";
import sql from "../db.js";
import type { createSchoolSchema } from "../schemas/schools.js";
import type { AuthUser } from "../types/interface.js";
import { schoolVisibleTo } from "./access.js";

type SchoolInput = z.infer<typeof createSchoolSchema>;

// Platform admins get every school. Others get only their own active schools.
export async function getSchools(user: AuthUser) {
  return await sql`
    SELECT s.id, s.name, s.country_code, s.timezone, s.status
    FROM schools s
    WHERE ${schoolVisibleTo(user)}
    ORDER BY s.name, s.id
  `;
}

// id comes from the URL, so it is compared as text: it may not be a number.
export async function getSchoolById(id: string) {
  const [school] = await sql`
    SELECT id, name, country_code, timezone, status
    FROM schools
    WHERE id::text = ${id}
  `;
  return school;
}

export async function createSchool(input: SchoolInput) {
  const [school] = await sql`
    INSERT INTO schools (name, country_code, timezone, status)
    VALUES (${input.name}, ${input.country_code}, ${input.timezone}, ${input.status})
    RETURNING id, name, country_code, timezone, status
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
      status = ${input.status}
    WHERE id::text = ${id}
    RETURNING id, name, country_code, timezone, status
  `;
  return school;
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
