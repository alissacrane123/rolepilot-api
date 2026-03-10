// Middleware to authenticate requests

import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-in-production";

// Extend Express Request type to include userId
// - every file can access req.userId without type errors
// - "claims on context" pattern — attach the authenticated user's
// identity to the request so downstream handlers can trust it
declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

// Runs before protected routes
export function authenticate(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  // 1. Check for authorization header
  if (!header) {
    res.status(401).json({ error: "missing authorization header" });
    return;
  }

  // 2. Extract token from header
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    res.status(401).json({ error: "invalid authorization format" });
    return;
  }

  try {
    // 3. Verify token
    const payload = jwt.verify(token, JWT_SECRET) as { user_id: string };
    // 4. Attach user_id to request if valid
    req.userId = payload.user_id;
    // 5. Continue to next middleware or route handler
    next();
  } catch {
    res.status(401).json({ error: "invalid token" });
  }
}

// used by login/register routes to create JWT
export function signToken(userId: string): string {
  return jwt.sign({ user_id: userId }, JWT_SECRET, { expiresIn: "7d" });
}
