import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/index.js";
import { meetings, jobApplications } from "../../db/schema/index.js";
import { eq, and, gte } from "drizzle-orm";
import { authenticate } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";

const idParams = z.object({ id: z.string().uuid() });
const meetingIdParams = z.object({ meetingId: z.string().uuid() });

const createMeetingSchema = z.object({
  scheduled_at: z.string().optional(),
  duration_minutes: z.number().optional(),
  timezone: z.string().optional(),
  location_type: z.string().default("video"),
  location_details: z.string().optional(),
  meeting_type: z.string().optional(),
  contact_name: z.string().optional(),
  contact_title: z.string().optional(),
  prep_notes: z.string().optional(),
});

// ============================================
// Nested routes: /api/applications/:id/meetings
// ============================================

const nestedRouter = Router();
nestedRouter.use(authenticate);

// POST /api/applications/:id/meetings
nestedRouter.post("/:id/meetings", validate(createMeetingSchema), async (req, res) => {
  const { id } = idParams.parse(req.params);

  const [app] = await db
    .select()
    .from(jobApplications)
    .where(and(
      eq(jobApplications.id, id),
      eq(jobApplications.userId, req.userId!)
    ))
    .limit(1);

  if (!app) {
    res.status(404).json({ error: "application not found" });
    return;
  }

  const body = req.body;
  const [meeting] = await db
    .insert(meetings)
    .values({
      applicationId: id,
      userId: req.userId!,
      stage: app.currentStage,
      scheduledAt: body.scheduled_at ? new Date(body.scheduled_at) : null,
      durationMinutes: body.duration_minutes,
      timezone: body.timezone,
      locationType: body.location_type || "video",
      locationDetails: body.location_details,
      meetingType: body.meeting_type,
      contactName: body.contact_name,
      contactTitle: body.contact_title,
      prepNotes: body.prep_notes,
    })
    .returning();

  res.status(201).json({ data: meeting });
});

// GET /api/applications/:id/meetings
nestedRouter.get("/:id/meetings", async (req, res) => {
  const { id } = idParams.parse(req.params);

  const results = await db
    .select()
    .from(meetings)
    .where(eq(meetings.applicationId, id))
    .orderBy(meetings.scheduledAt);

  res.json({ data: results });
});

// ============================================
// Global routes: /api/meetings/*
// ============================================

const globalRouter = Router();
globalRouter.use(authenticate);

// GET /api/meetings/upcoming
globalRouter.get("/upcoming", async (req, res) => {
  const results = await db
    .select()
    .from(meetings)
    .innerJoin(jobApplications, eq(meetings.applicationId, jobApplications.id))
    .where(and(
      eq(meetings.userId, req.userId!),
      gte(meetings.scheduledAt, new Date())
    ))
    .orderBy(meetings.scheduledAt);

  const filtered = results.filter(
    (r) => !["accepted", "rejected", "withdrawn"].includes(r.job_applications.currentStage)
  );

  res.json({ data: filtered.map((r) => r.meetings) });
});

// PATCH /api/meetings/:meetingId
globalRouter.patch("/:meetingId", async (req, res) => {
  const { meetingId } = meetingIdParams.parse(req.params);
  const body = req.body;
  const updates: Record<string, any> = {};

  if (body.scheduled_at !== undefined) updates.scheduledAt = body.scheduled_at ? new Date(body.scheduled_at) : null;
  if (body.duration_minutes !== undefined) updates.durationMinutes = body.duration_minutes;
  if (body.timezone !== undefined) updates.timezone = body.timezone;
  if (body.location_type !== undefined) updates.locationType = body.location_type;
  if (body.location_details !== undefined) updates.locationDetails = body.location_details;
  if (body.meeting_type !== undefined) updates.meetingType = body.meeting_type;
  if (body.contact_name !== undefined) updates.contactName = body.contact_name;
  if (body.contact_title !== undefined) updates.contactTitle = body.contact_title;
  if (body.prep_notes !== undefined) updates.prepNotes = body.prep_notes;
  if (body.post_notes !== undefined) updates.postNotes = body.post_notes;
  if (body.outcome !== undefined) updates.outcome = body.outcome;
  updates.updatedAt = new Date();

  const [meeting] = await db
    .update(meetings)
    .set(updates)
    .where(and(eq(meetings.id, meetingId), eq(meetings.userId, req.userId!)))
    .returning();

  if (!meeting) {
    res.status(404).json({ error: "meeting not found" });
    return;
  }

  res.json({ data: meeting });
});

// DELETE /api/meetings/:meetingId
globalRouter.delete("/:meetingId", async (req, res) => {
  const { meetingId } = meetingIdParams.parse(req.params);

  const result = await db
    .delete(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.userId, req.userId!)))
    .returning({ id: meetings.id });

  if (result.length === 0) {
    res.status(404).json({ error: "meeting not found" });
    return;
  }

  res.json({ message: "meeting deleted" });
});

export { nestedRouter as meetingRoutes, globalRouter as meetingGlobalRoutes };