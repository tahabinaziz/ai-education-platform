import type { z } from "zod";
import sql from "../db.js";
import type { createInvitationSchema } from "../schemas/invitations.js";
import type { AuthUser } from "../types/interface.js";

// The invitations that haven't been accepted yet. The code itself is never saved or shown.
export async function getInvitations(schoolId: number) {
  return await sql`
    SELECT id, email, role, student_id, relationship, expires_at, expires_at <= now() AS expired
    FROM invitations
    WHERE school_id = ${schoolId} AND accepted_at IS NULL
    ORDER BY id DESC
  `;
}

// The code works once, for 7 days. A new invitation replaces an earlier one
// for the same person that hasn't been accepted, so only the newest code works.
export async function createInvitation(
  schoolId: number,
  input: z.infer<typeof createInvitationSchema>,
  codeHash: string,
) {
  const studentId = input.role === "parent" ? input.student_id : null;
  const relationship = input.role === "parent" ? input.relationship : null;

  return await sql.begin(async (tx) => {
    await tx`
      DELETE FROM invitations
      WHERE school_id = ${schoolId} AND email = ${input.email} AND role = ${input.role}
        AND student_id IS NOT DISTINCT FROM ${studentId}::int AND accepted_at IS NULL
    `;
    const [invitation] = await tx`
      INSERT INTO invitations (school_id, email, role, student_id, relationship, token_hash, expires_at)
      VALUES (
        ${schoolId}, ${input.email}, ${input.role}, ${studentId}, ${relationship},
        ${codeHash}, now() + interval '7 days'
      )
      RETURNING id, school_id, email, role, student_id, relationship, expires_at
    `;
    return invitation;
  });
}

export async function getInvitation(schoolId: number, id: string) {
  const [invitation] = await sql`
    SELECT id, role FROM invitations
    WHERE school_id = ${schoolId} AND id::text = ${id} AND accepted_at IS NULL
  `;
  return invitation;
}

export async function deleteInvitation(id: number) {
  await sql`DELETE FROM invitations WHERE id = ${id} AND accepted_at IS NULL`;
}

// Uses the invitation and gives the user what it promises. Everything is in one
// transaction, so if something is wrong, the invitation stays unused.
export async function acceptInvitation(user: AuthUser, codeHash: string) {
  return await sql.begin(async (tx) => {
    // Locked, so the same code can't be used twice at once.
    const [invitation] = await tx`
      SELECT i.id, i.school_id, i.role, i.student_id, i.relationship, s.name AS school_name
      FROM invitations i JOIN schools s ON s.id = i.school_id
      WHERE i.token_hash = ${codeHash} AND i.accepted_at IS NULL AND i.expires_at > now()
        AND i.email = lower(${user.email}) AND s.status = 'active'
      FOR UPDATE OF i
    `;
    if (!invitation) {
      return { error: "This invitation is wrong, already used, expired or for another email" };
    }

    const { school_id, role, student_id, relationship } = invitation;
    const allowed = role === "school_admin" ? ["teacher", "admin"] : [role];
    if (!allowed.includes(user.platform_role)) {
      const account = role === "parent" ? "parent" : "teacher";
      return { error: `This invitation needs a ${account} account` };
    }

    if (role === "parent") {
      const [enrolled] = await tx`
        SELECT 1 FROM school_enrollments
        WHERE school_id = ${school_id} AND student_id = ${student_id} AND ended_on IS NULL
      `;
      if (!enrolled) return { error: "This child is no longer in the school" };
      const linked = await tx`
        INSERT INTO guardian_links (parent_user_id, student_id, relationship)
        VALUES (${user.id}, ${student_id}, ${relationship})
        ON CONFLICT DO NOTHING RETURNING id
      `;
      if (linked.length === 0) return { error: "You are already linked to this child" };
    } else {
      // Lock the user, so two invitations at once can't add them twice.
      await tx`SELECT 1 FROM users WHERE id = ${user.id} FOR UPDATE`;
      const [current] = await tx`
        SELECT id, role FROM school_memberships
        WHERE school_id = ${school_id} AND user_id = ${user.id} AND ended_at IS NULL
      `;
      // A teacher can become a school admin. Any other repeat changes nothing.
      if (current && !(current.role === "teacher" && role === "school_admin")) {
        return { error: "You are already in this school" };
      }
      if (current) await tx`UPDATE school_memberships SET ended_at = now() WHERE id = ${current.id}`;
      await tx`
        INSERT INTO school_memberships (school_id, user_id, role)
        VALUES (${school_id}, ${user.id}, ${role})
      `;
    }

    await tx`UPDATE invitations SET accepted_at = now() WHERE id = ${invitation.id}`;
    return { accepted: { school_id, school_name: invitation.school_name, role, student_id } };
  });
}
