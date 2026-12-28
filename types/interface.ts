// The request, plus the properties our middleware adds to it.
import type { Request } from "express";

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  platform_role: string | null;
}

export interface CustomRequest extends Request {
  user?: AuthUser;
  platform_role?: string | null;
  access_token?: string;
}

