import type { z } from "zod";
import type { updateUserSchema } from "../schemas/users.js";
import { generatePasswordHash, hashPassword, verifyPassword } from "../utility/crypt.js";
import sql from "../db.js";

export async function registerUser(name: string, email: string, password: string, platform_role: string) {
  const passwordHash = await hashPassword(password);

  const newUser = await sql`
    INSERT INTO users (full_name, email, platform_role, password, status)
    VALUES (${name}, ${email}, ${platform_role}, ${passwordHash}, 'active')
    RETURNING id
  `;

  return newUser[0];
}
export async function getUser(email:string) {
  return await sql`
    SELECT *
    FROM users
    WHERE email = ${email}
  `;
}

export async function getUserById(id: number) {
  const [user] = await sql`
    SELECT *
    FROM users
    WHERE id = ${id}
  `;
  return user;
}

// Every user, without passwords, and the schools they belong to now: where they
// work or, for parents, where their children are students or which they joined.
export async function getAllUsers() {
  return await sql`
    SELECT u.id, u.email, u.full_name, u.platform_role, u.status,
      COALESCE((
        SELECT json_agg(json_build_object('id', s.id, 'name', s.name) ORDER BY s.name)
        FROM schools s
        WHERE EXISTS (
          SELECT 1 FROM school_memberships m
          WHERE m.school_id = s.id AND m.user_id = u.id AND m.ended_at IS NULL
        ) OR EXISTS (
          SELECT 1 FROM school_enrollments e JOIN guardian_links l ON l.student_id = e.student_id
          WHERE e.school_id = s.id AND l.parent_user_id = u.id AND e.ended_on IS NULL
        ) OR EXISTS (
          SELECT 1 FROM invitations i
          WHERE i.school_id = s.id AND i.accepted_by = u.id AND i.role = 'parent'
        )
      ), '[]') AS schools
    FROM users u
    ORDER BY u.id
  `;
}

// In these functions id comes from the URL, so it is compared as text: it may not be a number.

// Returns undefined if the user doesn't exist.
export async function getUserStatus(id: string) {
  const [user] = await sql`SELECT status FROM users WHERE id::text = ${id}`;
  return user?.status as string | undefined;
}

// Returns undefined if the user doesn't exist.
export async function updateUser(id: string, input: z.infer<typeof updateUserSchema>) {
  const passwordHash = input.password ? await hashPassword(input.password) : null;
  const [user] = await sql`
    UPDATE users
    SET status = ${input.status},
      full_name = COALESCE(${input.full_name ?? null}, full_name),
      password = COALESCE(${passwordHash}, password)
    WHERE id::text = ${id}
    RETURNING id, email, full_name, platform_role, status
  `;
  return user;
}

// Returns false, and changes nothing, if the current password is wrong.
export async function changePassword(id: number, currentPassword: string, newPassword: string) {
  const user = await getUserById(id);
  if (!user || !(await verifyPassword(currentPassword, user.password))) return false;
  await sql`UPDATE users SET password = ${await hashPassword(newPassword)} WHERE id = ${id}`;
  return true;
}

// Also deletes the user's school memberships and links to children. The children stay.
// Returns undefined, and deletes nothing, if the user still has classes or consents.
export async function deleteUser(id: string) {
  const [user] = await sql`
    DELETE FROM users
    WHERE id::text = ${id}
      AND NOT EXISTS (SELECT 1 FROM class_teachers WHERE user_id = users.id)
      AND NOT EXISTS (SELECT 1 FROM consents WHERE given_by = users.id)
    RETURNING id
  `;
  return user;
}

export async function resetPassword(email:string, plainText:string) {
  const temPwd = await generatePasswordHash(plainText);
  await sql`
  UPDATE users SET password = ${temPwd.hashPwd}
  WHERE email = ${email}
  RETURNING id
  `;
}