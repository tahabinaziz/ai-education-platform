import { generatePasswordHash, hashPassword } from "../utility/crypt.js";
import sql from "../db.js";
export async function registerUser(name, email, password, platform_role) {
    const passwordHash = await hashPassword(password);
    const newUser = await sql `
    INSERT INTO users (full_name, email, platform_role, password, status)
    VALUES (${name}, ${email}, ${platform_role}, ${passwordHash}, true)
    RETURNING id
  `;
    return newUser[0];
}
export async function getUser(email) {
    return await sql `
    SELECT *
    FROM users
    WHERE email = ${email}
  `;
}
export async function getUserById(id) {
    const [user] = await sql `
    SELECT *
    FROM users
    WHERE id = ${id}
  `;
    return user;
}
export async function resetPassword(email, plainText) {
    const temPwd = await generatePasswordHash(plainText);
    await sql `
  UPDATE users SET password = ${temPwd.hashPwd}
  WHERE email = ${email}
  RETURNING id
  `;
}
