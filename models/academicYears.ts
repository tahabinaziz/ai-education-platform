import type { z } from "zod";
import sql from "../db.js";
import type { AuthUser } from "../types/interface.js";
import { schoolVisibleTo } from "./access.js";
import type { createAcademicYearSchema, updateAcademicYearSchema } from "../schemas/academicYears.js";

// The dates are returned as text, such as 2027-08-01.
const columns = sql`id, school_id, name, starts_on::text, ends_on::text`;

// The years of all schools the user may see, or only those of one school.
export async function getAcademicYears(user: AuthUser, schoolId?: string) {
  return await sql`
    SELECT ${columns} FROM academic_years
    WHERE EXISTS (SELECT 1 FROM schools s WHERE s.id = academic_years.school_id AND ${schoolVisibleTo(user)})
      ${schoolId ? sql`AND school_id::text = ${schoolId}` : sql``}
    ORDER BY school_id, academic_years.starts_on DESC
  `;
}

// id comes from the URL, so it is compared as text: it may not be a number.
export async function getAcademicYearById(id: string) {
  const [year] = await sql`SELECT ${columns} FROM academic_years WHERE id::text = ${id}`;
  return year;
}

// Returns undefined if the school doesn't exist.
export async function createAcademicYear(input: z.infer<typeof createAcademicYearSchema>) {
  const [year] = await sql`
    INSERT INTO academic_years (school_id, name, starts_on, ends_on)
    SELECT id, ${input.name}, ${input.starts_on}::date, ${input.ends_on}::date
    FROM schools WHERE id = ${input.school_id}
    RETURNING ${columns}
  `;
  return year;
}

// Returns undefined if the year doesn't exist.
export async function updateAcademicYear(id: string, input: z.infer<typeof updateAcademicYearSchema>) {
  const [year] = await sql`
    UPDATE academic_years
    SET name = ${input.name}, starts_on = ${input.starts_on}, ends_on = ${input.ends_on}
    WHERE id::text = ${id}
    RETURNING ${columns}
  `;
  return year;
}

// Returns undefined, and deletes nothing, if the year still has classes.
export async function deleteAcademicYear(id: number) {
  const [year] = await sql`
    DELETE FROM academic_years
    WHERE id = ${id} AND NOT EXISTS (SELECT 1 FROM classes WHERE academic_year_id = ${id})
    RETURNING id
  `;
  return year;
}
