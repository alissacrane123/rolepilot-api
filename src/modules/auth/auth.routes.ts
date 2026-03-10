// Auth routes

import { Router } from "express";
import bcrypt from "bcrypt";
import { z } from "zod";
import { db } from "../../db/index.js";
import { users } from "../../db/schema/index.js";
import { eq } from "drizzle-orm";
import { validate } from "../../middleware/validate.js";
import { signToken } from "../../middleware/auth.js";
import { formatUser } from "./profile.routes.js";

const router = Router();

// Zod schemas define exactly what each endpoint accepts
const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, "password must be at least 8 characters"),
  full_name: z.string().min(1, "full_name is required"),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

// ---- Routes ----

// POST /api/auth/register
router.post("/register", validate(registerSchema), async (req, res) => {
  const { email, password, full_name } = req.body;
  const normalizedEmail = email.trim().toLowerCase();

  // Check existence
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existing) {
    res.status(409).json({ error: "email already registered" });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const [user] = await db
    .insert(users)
    .values({
      email: normalizedEmail,
      passwordHash,
      fullName: full_name.trim(),
    })
    .returning();

  const token = signToken(user.id);

  res.status(201).json({
    data: { token, user: formatUser(user) },
  });
});

// POST /api/auth/login
router.post("/login", validate(loginSchema), async (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = email.trim().toLowerCase();

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (!user) {
    res.status(401).json({ error: "invalid email or password" });
    return;
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: "invalid email or password" });
    return;
  }

  const token = signToken(user.id);

  res.json({
    data: { token, user: formatUser(user) },
  });
});

export { router as authRoutes };