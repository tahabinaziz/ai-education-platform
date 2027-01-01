import type { TransactionSql } from "postgres";
import type { z } from "zod";
import sql from "../db.js";
import type { createInvitationSchema } from "../schemas/invitations.js";
import type { AuthUser } from "../types/interface.js";
import { getLinkedParent } from "./students.js";
import { hashPassword } from "../utility/crypt.js";

const wrongCode = "This invitation is wrong, already used, expired or for another email";

function getStatus(acceptedAt: Date | null, expiresAt: Date) {
  if (acceptedAt) return "accepted";
  if (expiresAt <= new Date()) return "expired";
  return "pending";
}

// All invitations of a school, newest first. The code itself is never saved or shown.
// The user's name is only joined after they accept, so inviting an email
// doesn't tell the school whether it already has an account.
export async function getInvitations(schoolId: number) {
  const invitations = await sql`
    SELECT
      invitations.id,
      invitations.email,
      users.full_name,
      invitations.role,
      invitations.student_id,
      students.full_name AS student_name,
      invitations.relationship,
      invitations.created_on,
      invitations.expires_at,
      invitations.accepted_at
    FROM invitations
    LEFT JOIN students ON students.id = invitations.student_id
    LEFT JOIN users ON lower(users.email) = invitations.email AND invitations.accepted_at IS NOT NULL
    WHERE invitations.school_id = ${schoolId}
    ORDER BY invitations.id DESC
  `;

  return invitations.map((invitation) => ({
    ...invitation,
    status: getStatus(invitation.accepted_at, invitation.expires_at),
  }));
}

// The code works once, for 7 days. A new invitation replaces an earlier one
// for the same person that hasn't been accepted, so only the newest code works.
export async function createInvitation(
  schoolId: number,
  input: z.infer<typeof createInvitationSchema>,
  codeHash: string,
) {
  const studentId = input.role === "parent" ? (input.student_id ?? null) : null;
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

// Thrown when an invitation can't be used. It undoes everything in the transaction.
export class InvitationError extends Error {}

// Finds an invitation that can still be used. Locked, so the same code can't be used twice at once.
async function findInvitation(tx: TransactionSql, email: string, codeHash: string) {
  const [invitation] = await tx`
    SELECT i.id, i.school_id, i.role, i.student_id, i.relationship, s.name AS school_name
    FROM invitations i JOIN schools s ON s.id = i.school_id
    WHERE i.token_hash = ${codeHash} AND i.accepted_at IS NULL AND i.expires_at > now()
      AND i.email = lower(${email}) AND s.status = 'active'
    FOR UPDATE OF i
  `;
  if (!invitation) throw new InvitationError(wrongCode);
  return invitation;
}

// For someone without an account: creates it with the role in the invitation and
// adds them to the school. Either both happen or neither.
export async function registerWithInvitation(
  name: string,
  email: string,
  password: string,
  codeHash: string,
) {
  const passwordHash = await hashPassword(password);

  return await sql.begin(async (tx) => {
    const { role } = await findInvitation(tx, email, codeHash);
    const [user] = await tx<AuthUser[]>`
      INSERT INTO users (full_name, email, platform_role, password, status)
      VALUES (${name}, ${email}, ${role}, ${passwordHash}, 'active')
      RETURNING id, email, full_name, platform_role
    `;
    return await joinSchool(tx, user, codeHash);
  });
}

// For someone who is logged in.
export async function acceptInvitation(user: AuthUser, codeHash: string) {
  return await sql.begin((tx) => joinSchool(tx, user, codeHash));
}

// Uses the invitation and gives the user what it promises.
async function joinSchool(tx: TransactionSql, user: AuthUser, codeHash: string) {
  const invitation = await findInvitation(tx, user.email, codeHash);

  const { school_id, role, student_id, relationship } = invitation;
  // Teacher and school admin accounts can have either role in a school.
  const allowed: Record<string, string[]> = {
    school_admin: ["school_admin", "teacher", "platform_admin"],
    teacher: ["teacher", "school_admin"],
    parent: ["parent"],
  };
  if (!allowed[role].includes(user.platform_role ?? "")) {
    throw new InvitationError(`This invitation needs a ${role.replace("_", " ")} account`);
  }

  if (role === "parent" && !student_id) {
    // Only joins the school: the school assigns the children.
    const [joined] = await tx`
      SELECT 1 FROM invitations WHERE school_id = ${school_id} AND role = 'parent' AND accepted_by = ${user.id}
    `;
    if (joined) throw new InvitationError("You are already in this school");
  } else if (role === "parent") {
    const [enrolled] = await tx`
      SELECT 1 FROM school_enrollments
      WHERE school_id = ${school_id} AND student_id = ${student_id} AND ended_on IS NULL
    `;
    if (!enrolled) throw new InvitationError("This child is no longer in the school");
    const linkedId = await getLinkedParent(tx, student_id);
    if (linkedId === user.id) throw new InvitationError("You are already linked to this child");
    if (linkedId) throw new InvitationError("This child is already linked to another parent. Please ask the school");
    await tx`
      INSERT INTO guardian_links (parent_user_id, student_id, relationship)
      VALUES (${user.id}, ${student_id}, ${relationship})
    `;
  } else {
    // Lock the user, so two invitations at once can't add them twice.
    await tx`SELECT 1 FROM users WHERE id = ${user.id} FOR UPDATE`;
    const [current] = await tx`
      SELECT id, role FROM school_memberships
      WHERE school_id = ${school_id} AND user_id = ${user.id} AND ended_at IS NULL
    `;
    // A teacher can become a school admin. Any other repeat changes nothing.
    if (current && !(current.role === "teacher" && role === "school_admin")) {
      throw new InvitationError("You are already in this school");
    }
    if (current) await tx`UPDATE school_memberships SET ended_at = now() WHERE id = ${current.id}`;
    await tx`
      INSERT INTO school_memberships (school_id, user_id, role)
      VALUES (${school_id}, ${user.id}, ${role})
    `;
  }

  await tx`UPDATE invitations SET accepted_at = now(), accepted_by = ${user.id} WHERE id = ${invitation.id}`;
  return { school_id, school_name: invitation.school_name, role, student_id };
}
