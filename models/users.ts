import type { z } from "zod";
import type { updateUserSchema } from "../schemas/users.js";
import { generatePasswordHash, hashPassword } from "../utility/crypt.js";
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

// Every user, without passwords, and the schools they work at now.
export async function getAllUsers() {
  return await sql`
    SELECT u.id, u.email, u.full_name, u.platform_role, u.status,
      COALESCE(
        json_agg(json_build_object('id', s.id, 'name', s.name) ORDER BY s.name) FILTER (WHERE s.id IS NOT NULL),
        '[]'
      ) AS schools
    FROM users u
    LEFT JOIN school_memberships m ON m.user_id = u.id AND m.ended_at IS NULL
    LEFT JOIN schools s ON s.id = m.school_id
    GROUP BY u.id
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

// Also deletes the user's school memberships. Returns undefined, and deletes nothing,
// if the user still has classes, children or consents.
export async function deleteUser(id: string) {
  const [user] = await sql`
    DELETE FROM users
    WHERE id::text = ${id}
      AND NOT EXISTS (SELECT 1 FROM class_teachers WHERE user_id = users.id)
      AND NOT EXISTS (SELECT 1 FROM guardian_links WHERE parent_user_id = users.id)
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