import type { NextFunction, Response } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { getUserById } from "../models/users.js";
import type { CustomRequest } from "../types/interface.js";

// Is the user logged in and active?
const authorization = async (req: CustomRequest, res: Response, next: NextFunction) => {
  const token =
    req.headers.authorization?.replace("Bearer ", "") ?? req.cookies?.access_token;

  let data: JwtPayload;
  try {
    data = jwt.verify(token, process.env.JWT_SECRET!) as JwtPayload;
  } catch {
    return res.status(401).json({ error: "Please log in" });
  }

  const user = await getUserById(data.id);
  if (user?.status !== "active") {
    return res.status(401).json({ error: "Please log in" });
  }

  // Copy only what's needed, so the password hash stays out of req.user.
  const { id, email, full_name, platform_role } = user;
  req.user = { id, email, full_name, platform_role };
  req.platform_role = platform_role;
  next();
};

export default authorization;
