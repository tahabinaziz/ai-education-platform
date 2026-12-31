import sql from "../db.js";

// A membership without ended_at is current. Ended ones are kept as history.

export async function getMembers(schoolId: number) {
  return await sql`
    SELECT u.id, u.full_name, u.email, u.status, m.role, m.started_at
    FROM school_memberships m JOIN users u ON u.id = m.user_id
    WHERE m.school_id = ${schoolId} AND m.ended_at IS NULL
    ORDER BY m.role, u.full_name, u.id
  `;
}

// The schools this user works at, and their role there.
export async function getMySchools(userId: number) {
  return await sql`
    SELECT s.id, s.name, m.role
    FROM school_memberships m JOIN schools s ON s.id = m.school_id
    WHERE m.user_id = ${userId} AND m.ended_at IS NULL AND s.status = 'active'
    ORDER BY s.name
  `;
}

// Returns undefined if the user isn't in the school.
export async function getMemberRole(schoolId: string, userId: string) {
  const [member] = await sql`
    SELECT role FROM school_memberships
    WHERE school_id::text = ${schoolId} AND user_id::text = ${userId} AND ended_at IS NULL
  `;
  return member?.role as string | undefined;
}

// Does the user currently work at any school other than this one?
export async function worksElsewhere(schoolId: string, userId: string) {
  const rows = await sql`
    SELECT 1 FROM school_memberships
    WHERE school_id::text <> ${schoolId} AND user_id::text = ${userId} AND ended_at IS NULL
  `;
  return rows.length > 0;
}

// Only active teachers, school admins and platform admins can work at a school.
// Platform admins can't have the role teacher.
export async function canBeMember(userId: number, role: string) {
  const rows = await sql`
    SELECT 1 FROM users
    WHERE id = ${userId} AND status = 'active'
      AND (platform_role IN ('teacher', 'school_admin') OR (platform_role = 'platform_admin' AND ${role} = 'school_admin'))
  `;
  return rows.length > 0;
}

// Returns undefined if the user is already in the school, with either role.
export async function addMember(schoolId: number, userId: number, role: string) {
  return await sql.begin(async (tx) => {
    // Lock the user, so two requests at once can't add them twice.
    await tx`SELECT 1 FROM users WHERE id = ${userId} FOR UPDATE`;
    const [member] = await tx`
      INSERT INTO school_memberships (school_id, user_id, role)
      SELECT ${schoolId}::int, ${userId}::int, ${role}
      WHERE NOT EXISTS (
        SELECT 1 FROM school_memberships
        WHERE school_id = ${schoolId} AND user_id = ${userId} AND ended_at IS NULL
      )
      RETURNING school_id, user_id, role, started_at
    `;
    return member;
  });
}

// Also takes the user off the school's classes, so they can't see its students
// any more. Returns undefined if the user isn't in the school.
export async function removeMember(schoolId: string, userId: string) {
  return await sql.begin(async (tx) => {
    const [ended] = await tx`
      UPDATE school_memberships SET ended_at = now()
      WHERE school_id::text = ${schoolId} AND user_id::text = ${userId} AND ended_at IS NULL
      RETURNING id
    `;
    if (!ended) return undefined;

    await tx`
      DELETE FROM class_teachers
      WHERE user_id::text = ${userId}
        AND class_id IN (SELECT id FROM classes WHERE school_id::text = ${schoolId})
    `;
    return ended;
  });
}
