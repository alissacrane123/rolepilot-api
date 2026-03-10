import { Router } from "express";
import multer from "multer";
import { execSync, } from "child_process";
import { writeFileSync, unlinkSync } from "fs";
import { extname } from "path";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { db } from "../../db/index.js";
import { users } from "../../db/schema/index.js";
import { eq } from "drizzle-orm";
import { authenticate } from "../../middleware/auth.js";

const router = Router();
router.use(authenticate);

// ---- S3 Client ----
// On EC2 with an IAM role, credentials are automatic.
// Locally, uses ~/.aws/credentials from `aws configure`.
const s3 = new S3Client({
  region: process.env.AWS_REGION || "us-east-2",
});
const S3_BUCKET = process.env.S3_BUCKET;

// Multer stores in memory since we upload to S3
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = extname(file.originalname).toLowerCase();
    if ([".pdf", ".txt", ".md"].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("only .pdf, .txt, and .md files are supported"));
    }
  },
});

// Helper: format user for API response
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

// Helper: extract text from PDF buffer
function extractTextFromPDF(buffer: Buffer): string {
  const tmpPath = `/tmp/resume_${Date.now()}.pdf`;
  writeFileSync(tmpPath, buffer);
  try {
    const text = execSync(`pdftotext -layout "${tmpPath}" -`).toString().trim();
    unlinkSync(tmpPath);
    return text;
  } catch {
    try { unlinkSync(tmpPath); } catch {}
    return "";
  }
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

// POST /api/profile/resume (file upload → S3)
router.post("/resume", upload.single("resume"), async (req, res) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: "resume file is required" });
    return;
  }

  const ext = extname(file.originalname).toLowerCase();
  const s3Key = `resumes/${req.userId!}/${Date.now()}${ext}`;

  // Upload to S3
  await s3.send(
    new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: s3Key,
      Body: file.buffer,
      ContentType: file.mimetype,
    })
  );

  // Extract text
  let resumeText = "";
  if (ext === ".txt" || ext === ".md") {
    resumeText = file.buffer.toString("utf-8");
  } else if (ext === ".pdf") {
    resumeText = extractTextFromPDF(file.buffer);
  }

  // Save S3 key to database
  const [user] = await db
    .update(users)
    .set({
      resumeUrl: s3Key,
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

// GET /api/profile/resume/download (presigned URL)
router.get("/resume/download", async (req, res) => {
  const [user] = await db
    .select({ resumeUrl: users.resumeUrl })
    .from(users)
    .where(eq(users.id, req.userId!))
    .limit(1);

  if (!user?.resumeUrl) {
    res.status(404).json({ error: "no resume uploaded" });
    return;
  }

  const command = new GetObjectCommand({
    Bucket: S3_BUCKET,
    Key: user.resumeUrl,
  });
  const downloadUrl = await getSignedUrl(s3, command, { expiresIn: 900 });

  res.json({ data: { url: downloadUrl } });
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