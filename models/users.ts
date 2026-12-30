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

// Every user, without passwords.
export async function getAllUsers() {
  return await sql`
    SELECT id, email, full_name, platform_role, status
    FROM users
    ORDER BY id
  `;
}

export async function resetPassword(email:string, plainText:string) {
  const temPwd = await generatePasswordHash(plainText);
  await sql`
  UPDATE users SET password = ${temPwd.hashPwd}
  WHERE email = ${email}
  RETURNING id
  `;
}