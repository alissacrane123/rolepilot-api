// Application routes
import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/index.js";
import {
  jobApplications,
  jobAnalysis,
  applicationMatch,
  stageHistory,
  users,
  meetings,
  coverLetters,
} from "../../db/schema/index.js";
import { eq, and, desc, sql } from "drizzle-orm";
import { authenticate } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { extractJobData, generateCoverLetter } from "../../services/ai.js";

const router = Router();
router.use(authenticate);

// Stage constants — defined once, used everywhere
const VALID_STAGES = new Set([
  "saved",
  "applied",
  "recruiter_response",
  "phone_screen",
  "technical_interview",
  "onsite_final",
  "offer",
  "accepted",
  "rejected",
  "withdrawn",
]);
const TERMINAL_STAGES = new Set(["accepted", "rejected", "withdrawn"]);

// ---- Schemas ----

const idParams = z.object({ id: z.string().uuid() });

const createAppSchema = z
  .object({
    job_url: z.string().optional(),
    raw_posting_text: z.string().optional(),
    company_name: z.string().optional(),
    role_title: z.string().optional(),
  })
  .refine((d) => d.job_url || d.company_name, {
    message: "job_url or company_name is required",
  });

const updateStageSchema = z.object({
  to_stage: z.string(),
  notes: z.string().optional(),
  meeting: z
    .object({
      scheduled_at: z.string().optional(),
      duration_minutes: z.number().optional(),
      timezone: z.string().optional(),
      location_type: z.string().default("video"),
      location_details: z.string().optional(),
      meeting_type: z.string().optional(),
      contact_name: z.string().optional(),
      contact_title: z.string().optional(),
      prep_notes: z.string().optional(),
    })
    .optional(),
});

const coverLetterSchema = z.object({
  tone: z
    .enum(["professional", "conversational", "enthusiastic"])
    .default("professional"),
});

// ---- Helper: get full application with analysis and match ----

async function getFullApplication(appId: string, userId: string) {
  const [app] = await db
    .select()
    .from(jobApplications)
    .where(
      and(eq(jobApplications.id, appId), eq(jobApplications.userId, userId)),
    )
    .limit(1);

  if (!app) return null;

  const [analysis] = await db
    .select()
    .from(jobAnalysis)
    .where(eq(jobAnalysis.applicationId, appId))
    .limit(1);

  const [match] = await db
    .select()
    .from(applicationMatch)
    .where(eq(applicationMatch.applicationId, appId))
    .limit(1);

  const history = await db
    .select()
    .from(stageHistory)
    .where(eq(stageHistory.applicationId, appId))
    .orderBy(stageHistory.movedAt);

  return {
    ...app,
    // Flatten analysis and match into the response for frontend compatibility
    company_summary: analysis?.companySummary,
    role_summary: analysis?.roleSummary,
    required_skills: analysis?.requiredSkills ?? [],
    nice_to_have_skills: analysis?.niceToHaveSkills ?? [],
    key_technologies: analysis?.keyTechnologies ?? [],
    experience_level: analysis?.experienceLevel,
    salary_range: analysis?.salaryRange,
    location: analysis?.location,
    remote_policy: analysis?.remotePolicy,
    match_score: match?.matchScore,
    matching_strengths: match?.matchingStrengths ?? [],
    potential_gaps: match?.potentialGaps ?? [],
    interview_focus_areas: match?.interviewFocusAreas ?? [],
    suggested_talking_points: match?.suggestedTalkingPoints ?? [],
    stage_history: history,
  };
}

// POST /api/applications
router.post("/", validate(createAppSchema), async (req, res) => {
  const body = req.body;

  const [application] = await db
    .insert(jobApplications)
    .values({
      userId: req.userId!,
      jobUrl: body.job_url,
      rawPostingText: body.raw_posting_text,
      companyName: body.company_name,
      roleTitle: body.role_title,
    })
    .returning();

  // Create initial stage history
  await db.insert(stageHistory).values({
    applicationId: application.id,
    toStage: "saved",
    notes: "Application created",
  });

  // Kick off AI processing in background
  if (body.raw_posting_text) {
    processApplication(application.id, req.userId!).catch((err) =>
      console.error("AI processing error:", err),
    );
  }

  const full = await getFullApplication(application.id, req.userId!);
  res.status(201).json({ data: full });
});

// GET /api/applications
router.get("/", async (req, res) => {
  const apps = await db
    .select()
    .from(jobApplications)
    .where(eq(jobApplications.userId, req.userId!))
    .orderBy(desc(jobApplications.updatedAt));

  // For list view, join analysis and match for each app
  const fullApps = await Promise.all(
    apps.map(async (app) => {
      const [analysis] = await db
        .select()
        .from(jobAnalysis)
        .where(eq(jobAnalysis.applicationId, app.id))
        .limit(1);

      const [match] = await db
        .select()
        .from(applicationMatch)
        .where(eq(applicationMatch.applicationId, app.id))
        .limit(1);

      return {
        ...app,
        company_summary: analysis?.companySummary,
        role_summary: analysis?.roleSummary,
        required_skills: analysis?.requiredSkills ?? [],
        nice_to_have_skills: analysis?.niceToHaveSkills ?? [],
        key_technologies: analysis?.keyTechnologies ?? [],
        experience_level: analysis?.experienceLevel,
        salary_range: analysis?.salaryRange,
        location: analysis?.location,
        remote_policy: analysis?.remotePolicy,
        match_score: match?.matchScore,
        matching_strengths: match?.matchingStrengths ?? [],
        potential_gaps: match?.potentialGaps ?? [],
        interview_focus_areas: match?.interviewFocusAreas ?? [],
        suggested_talking_points: match?.suggestedTalkingPoints ?? [],
      };
    }),
  );

  res.json({ data: fullApps });
});

// GET /api/applications/board
router.get("/board", async (req, res) => {
  const apps = await db
    .select()
    .from(jobApplications)
    .where(eq(jobApplications.userId, req.userId!))
    .orderBy(desc(jobApplications.updatedAt));

  const board: Record<string, any[]> = {};
  for (const stage of VALID_STAGES) {
    board[stage] = [];
  }

  // Batch fetch all analysis and match data
  const appIds = apps.map((a) => a.id);

  let analysisMap = new Map<string, any>();
  let matchMap = new Map<string, any>();

  if (appIds.length > 0) {
    const analyses = await db
      .select()
      .from(jobAnalysis)
      .where(sql`${jobAnalysis.applicationId} IN ${appIds}`);

    const matches = await db
      .select()
      .from(applicationMatch)
      .where(sql`${applicationMatch.applicationId} IN ${appIds}`);

    for (const a of analyses) analysisMap.set(a.applicationId, a);
    for (const m of matches) matchMap.set(m.applicationId, m);
  }

  for (const app of apps) {
    const analysis = analysisMap.get(app.id);
    const match = matchMap.get(app.id);

    const full = {
      ...app,
      salary_range: analysis?.salaryRange,
      remote_policy: analysis?.remotePolicy,
      experience_level: analysis?.experienceLevel,
      match_score: match?.matchScore,
    };

    if (board[app.currentStage]) {
      board[app.currentStage].push(full);
    }
  }

  res.json({ data: board });
});

// GET /api/applications/:id
router.get("/:id", async (req, res) => {
  const full = await getFullApplication(req.params.id, req.userId!);

  if (!full) {
    res.status(404).json({ error: "application not found" });
    return;
  }

  res.json({ data: full });
});

// PATCH /api/applications/:id/stage
router.patch("/:id/stage", validate(updateStageSchema), async (req, res) => {
  const { to_stage, notes, meeting } = req.body;
  const { id } = idParams.parse(req.params);

  if (!VALID_STAGES.has(to_stage)) {
    res.status(400).json({ error: "invalid stage" });
    return;
  }

  const [app] = await db
    .select()
    .from(jobApplications)
    .where(
      and(eq(jobApplications.id, id), eq(jobApplications.userId, req.userId!)),
    )
    .limit(1);

  if (!app) {
    res.status(404).json({ error: "application not found" });
    return;
  }

  if (TERMINAL_STAGES.has(app.currentStage)) {
    res.status(400).json({
      error: "cannot transition from terminal stage: " + app.currentStage,
    });
    return;
  }

  if (app.currentStage === to_stage) {
    res.status(400).json({ error: "already in stage: " + to_stage });
    return;
  }

  // Update stage
  await db
    .update(jobApplications)
    .set({ currentStage: to_stage, updatedAt: new Date() })
    .where(eq(jobApplications.id, id));

  // Insert history
  await db.insert(stageHistory).values({
    applicationId: id,
    fromStage: app.currentStage,
    toStage: to_stage,
    notes,
  });

  // Create meeting if included
  if (meeting) {
    await db.insert(meetings).values({
      applicationId: id,
      userId: req.userId!,
      stage: to_stage,
      scheduledAt: meeting.scheduled_at ? new Date(meeting.scheduled_at) : null,
      durationMinutes: meeting.duration_minutes,
      timezone: meeting.timezone,
      locationType: meeting.location_type || "video",
      locationDetails: meeting.location_details,
      meetingType: meeting.meeting_type,
      contactName: meeting.contact_name,
      contactTitle: meeting.contact_title,
      prepNotes: meeting.prep_notes,
    });
  }

  const full = await getFullApplication(id, req.userId!);
  res.json({ data: full, message: "stage updated to " + to_stage });
});

// POST /api/applications/:id/reanalyze
router.post("/:id/reanalyze", async (req, res) => {
  const [app] = await db
    .select()
    .from(jobApplications)
    .where(
      and(
        eq(jobApplications.id, req.params.id),
        eq(jobApplications.userId, req.userId!),
      ),
    )
    .limit(1);

  if (!app) {
    res.status(404).json({ error: "application not found" });
    return;
  }

  if (!app.rawPostingText) {
    res.status(400).json({ error: "no job posting text to analyze" });
    return;
  }

  await db
    .update(jobApplications)
    .set({ processingStatus: "processing", updatedAt: new Date() })
    .where(eq(jobApplications.id, req.params.id));

  processApplication(req.params.id, req.userId!).catch((err) =>
    console.error("AI reanalysis error:", err),
  );

  res.json({ message: "re-analysis started" });
});

// GET /api/applications/:id/history
router.get("/:id/history", async (req, res) => {
  const history = await db
    .select()
    .from(stageHistory)
    .where(eq(stageHistory.applicationId, req.params.id))
    .orderBy(stageHistory.movedAt);

  res.json({ data: history });
});

// POST /api/applications/:id/cover-letter
router.post(
  "/:id/cover-letter",
  validate(coverLetterSchema),
  async (req, res) => {
    const { tone } = req.body;
    const { id } = idParams.parse(req.params);


    const [app] = await db
      .select()
      .from(jobApplications)
      .where(
        and(
          eq(jobApplications.id, id),
          eq(jobApplications.userId, req.userId!),
        ),
      )
      .limit(1);

    if (!app) {
      res.status(404).json({ error: "application not found" });
      return;
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, req.userId!))
      .limit(1);

    // Get analysis data for the cover letter prompt
    const [analysis] = await db
      .select()
      .from(jobAnalysis)
      .where(eq(jobAnalysis.applicationId, id))
      .limit(1);

    const content = await generateCoverLetter(app, analysis, user, tone);

    // Get next version number
    const [maxVersion] = await db
      .select({ max: sql<number>`COALESCE(MAX(${coverLetters.version}), 0)` })
      .from(coverLetters)
      .where(eq(coverLetters.applicationId, id));

    const [cl] = await db
      .insert(coverLetters)
      .values({
        applicationId: id,
        content,
        tone,
        version: (maxVersion?.max || 0) + 1,
      })
      .returning();

    res.status(201).json({ data: cl });
  },
);

// GET /api/applications/:id/cover-letters
router.get("/:id/cover-letters", async (req, res) => {
  const { id } = idParams.parse(req.params);

  const letters = await db
    .select()
    .from(coverLetters)
    .where(eq(coverLetters.applicationId, id))
    .orderBy(desc(coverLetters.version));

  res.json({ data: letters });
});

// ---- Background AI Processing ----

async function processApplication(appId: string, userId: string) {
  try {
    await db
      .update(jobApplications)
      .set({ processingStatus: "processing" })
      .where(eq(jobApplications.id, appId));

    const [app] = await db
      .select()
      .from(jobApplications)
      .where(eq(jobApplications.id, appId));

    const [user] = await db.select().from(users).where(eq(users.id, userId));

    if (!app?.rawPostingText) {
      await db
        .update(jobApplications)
        .set({ processingStatus: "needs_text" })
        .where(eq(jobApplications.id, appId));
      return;
    }

    console.log(`AI processing started for ${appId}`);
    const result = await extractJobData(app.rawPostingText, user);

    // Upsert analysis — insert or replace if re-analyzing
    const [existingAnalysis] = await db
      .select({ id: jobAnalysis.id })
      .from(jobAnalysis)
      .where(eq(jobAnalysis.applicationId, appId))
      .limit(1);

    if (existingAnalysis) {
      await db
        .update(jobAnalysis)
        .set({
          companySummary: result.company_summary,
          roleSummary: result.role_summary,
          requiredSkills: result.required_skills,
          niceToHaveSkills: result.nice_to_have_skills,
          keyTechnologies: result.key_technologies,
          experienceLevel: result.experience_level,
          salaryRange: result.salary_range,
          location: result.location,
          remotePolicy: result.remote_policy,
          updatedAt: new Date(),
        })
        .where(eq(jobAnalysis.id, existingAnalysis.id));
    } else {
      await db.insert(jobAnalysis).values({
        applicationId: appId,
        companySummary: result.company_summary,
        roleSummary: result.role_summary,
        requiredSkills: result.required_skills,
        niceToHaveSkills: result.nice_to_have_skills,
        keyTechnologies: result.key_technologies,
        experienceLevel: result.experience_level,
        salaryRange: result.salary_range,
        location: result.location,
        remotePolicy: result.remote_policy,
      });
    }

    // Upsert match
    const [existingMatch] = await db
      .select({ id: applicationMatch.id })
      .from(applicationMatch)
      .where(eq(applicationMatch.applicationId, appId))
      .limit(1);

    if (existingMatch) {
      await db
        .update(applicationMatch)
        .set({
          matchScore: result.match_score,
          matchingStrengths: result.matching_strengths,
          potentialGaps: result.potential_gaps,
          interviewFocusAreas: result.interview_focus_areas,
          suggestedTalkingPoints: result.suggested_talking_points,
          updatedAt: new Date(),
        })
        .where(eq(applicationMatch.id, existingMatch.id));
    } else {
      await db.insert(applicationMatch).values({
        applicationId: appId,
        matchScore: result.match_score,
        matchingStrengths: result.matching_strengths,
        potentialGaps: result.potential_gaps,
        interviewFocusAreas: result.interview_focus_areas,
        suggestedTalkingPoints: result.suggested_talking_points,
      });
    }

    // Update application status — only touching the application table
    await db
      .update(jobApplications)
      .set({
        companyName: result.company_name || app.companyName,
        roleTitle: result.role_title || app.roleTitle,
        processingStatus: "complete",
        updatedAt: new Date(),
      })
      .where(eq(jobApplications.id, appId));

    console.log(`AI complete for ${appId} (score: ${result.match_score})`);
  } catch (err) {
    console.error("AI extraction error:", err);
    await db
      .update(jobApplications)
      .set({ processingStatus: "failed", updatedAt: new Date() })
      .where(eq(jobApplications.id, appId));
  }
}

export { router as applicationRoutes };
