import type { NextFunction, Response } from "express";
import { getUser } from "../models/users.js";
import jwt from "jsonwebtoken";
import { flattenError, ZodError } from "zod";
import { loginSchema } from "../schemas/auth.js";
import { verifyPassword } from "../utility/crypt.js";
import type { CustomRequest } from "../types/interface.js";

const { JWT_SECRET } = process.env;
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is not set. Add it to backend/.env");
}
const secretKey: string = JWT_SECRET;

const authenticationMiddleware = async (req: CustomRequest, res: Response, next: NextFunction) => {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const user = await getUser(email);

    if (!user || user.length === 0) {
      return res.status(400).json({ error: "User not found" });
    } else if (user.length > 1) {
      return res.status(400).json({ error: "Multiple users with same email" });
    }

    const validate = await verifyPassword(password, user[0].password);

    if (validate !== true) {
      return res.status(400).json({ error: "Wrong password" });
    }

    // Checked after the password, so strangers can't look up an account's status.
    if (user[0].status !== "active") {
      return res.status(403).json({ error: "This account is not active" });
    }

    // Copy only what's needed, so the password hash stays out of req.user.
    req.user = {
      id: user[0].id,
      email: user[0].email,
      full_name: user[0].full_name,
      platform_role: user[0].platform_role,
    };

    const token = jwt.sign(
      {
        id: req.user.id,
        name: req.user.full_name,
        email: req.user.email,
        platform_role: req.user.platform_role,
      },
      secretKey,
      { expiresIn: 60 * 60 * 8 }
    );
    req.access_token = token;
    return next();
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        error: "Invalid input",
        fields: flattenError(error).fieldErrors,
      });
    }
    console.log("err", error);
    return res.status(400).json({ error: "Authentication failed" });
  }
};

export default authenticationMiddleware;