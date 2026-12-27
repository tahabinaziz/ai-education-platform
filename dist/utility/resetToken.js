import jwt from "jsonwebtoken";
import { getUserById } from "../model/users.js";
// The user's current password hash is part of the signing key, so a token
// stops working as soon as the password changes: each link works only once.
const resetKey = (passwordHash) => {
    const { JWT_SECRET } = process.env;
    if (!JWT_SECRET) {
        throw new Error("JWT_SECRET is not set. Add it to backend/.env");
    }
    return `${JWT_SECRET}:reset:${passwordHash}`;
};
export function createResetToken(userId, passwordHash) {
    return jwt.sign({ id: userId }, resetKey(passwordHash), { expiresIn: "30m" });
}
// Returns the user the token belongs to, or null if it is invalid or expired.
export async function getResetTokenUser(token) {
    // Not trusted yet: the id only tells us whose key to verify with.
    const unverified = jwt.decode(token);
    if (!unverified || typeof unverified === "string")
        return null;
    if (!Number.isInteger(unverified.id))
        return null;
    const user = await getUserById(unverified.id);
    if (!user)
        return null;
    const key = resetKey(user.password);
    try {
        jwt.verify(token, key, { algorithms: ["HS256"] });
        return user;
    }
    catch {
        return null;
    }
}
