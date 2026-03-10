// Profile routes

import { Router } from "express";
import multer from "multer";
import { execSync } from "child_process";
import { readFileSync, mkdirSync } from "fs";
import { extname, join } from "path";
import { db } from "../../db/index.js";
import { users } from "../../db/schema/index.js";
import { eq } from "drizzle-orm";
import { authenticate } from "../../middleware/auth.js";

const router = Router();

// All profile routes require auth
router.use(authenticate);

// Multer config for file uploads
const upload = multer({
  dest: "./uploads/resumes",
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (_req, file, cb) => {
    const ext = extname(file.originalname).toLowerCase();
    if ([".pdf", ".txt", ".md"].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("only .pdf, .txt, and .md files are supported"));
    }
  },
});

// Helper: format user for API response (snake_case for frontend compat)
export function formatUser(user: any) {
  return {
    id: user.id,
    email: user.email,
    full_name: user.fullName,
    resume_url: user.resumeUrl,
    resume_text: user.resumeText,
    skills: user.skills,
    experience_years: user.experienceYears,
    target_role: user.targetRole,
    target_salary_min: user.targetSalaryMin,
    target_salary_max: user.targetSalaryMax,
    preferred_locations: user.preferredLocations,
    created_at: user.createdAt,
    updated_at: user.updatedAt,
  };
}

// GET /api/profile
router.get("/", async (req, res) => {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, req.userId!))
    .limit(1);

  if (!user) {
    res.status(404).json({ error: "user not found" });
    return;
  }

  res.json({ data: formatUser(user) });
});

// PATCH /api/profile
router.patch("/", async (req, res) => {
  const body = req.body;
  const updates: Record<string, any> = {};

  if (body.full_name !== undefined) updates.fullName = body.full_name;
  if (body.skills !== undefined) updates.skills = body.skills;
  if (body.experience_years !== undefined)
    updates.experienceYears = body.experience_years;
  if (body.target_role !== undefined) updates.targetRole = body.target_role;
  if (body.target_salary_min !== undefined)
    updates.targetSalaryMin = body.target_salary_min;
  if (body.target_salary_max !== undefined)
    updates.targetSalaryMax = body.target_salary_max;
  if (body.preferred_locations !== undefined)
    updates.preferredLocations = body.preferred_locations;

  updates.updatedAt = new Date();

  const [user] = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, req.userId!))
    .returning();

  res.json({ data: formatUser(user) });
});

// POST /api/profile/resume (file upload)
router.post("/resume", upload.single("resume"), async (req, res) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: "resume file is required" });
    return;
  }

  const ext = extname(file.originalname).toLowerCase();
  let resumeText = "";

  if (ext === ".txt" || ext === ".md") {
    resumeText = readFileSync(file.path, "utf-8");
  } else if (ext === ".pdf") {
    try {
      resumeText = execSync(`pdftotext -layout "${file.path}" -`)
        .toString()
        .trim();
    } catch {
      resumeText = "";
    }
  }

  const [user] = await db
    .update(users)
    .set({
      resumeUrl: file.path,
      resumeText,
      updatedAt: new Date(),
    })
    .where(eq(users.id, req.userId!))
    .returning();

  res.json({
    data: formatUser(user),
    message: "resume uploaded successfully",
  });
});

// POST /api/profile/resume/text
router.post("/resume/text", async (req, res) => {
  const { resume_text } = req.body;

  if (!resume_text?.trim()) {
    res.status(400).json({ error: "resume_text is required" });
    return;
  }

  const [user] = await db
    .update(users)
    .set({
      resumeText: resume_text,
      updatedAt: new Date(),
    })
    .where(eq(users.id, req.userId!))
    .returning();

  res.json({
    data: formatUser(user),
    message: "resume text saved successfully",
  });
});

export { router as profileRoutes };