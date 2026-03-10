import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/index.js";
import { notes } from "../../db/schema/index.js";
import { eq, and, desc } from "drizzle-orm";
import { authenticate } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";

const idParams = z.object({ id: z.string().uuid() });
const noteIdParams = z.object({ noteId: z.string().uuid() });

const createNoteSchema = z.object({
  title: z.string().default("Untitled Note"),
  content: z.string().optional(),
});

// ============================================
// Nested routes: /api/applications/:id/notes
// ============================================

const nestedRouter = Router();
nestedRouter.use(authenticate);

// POST /api/applications/:id/notes
nestedRouter.post("/:id/notes", validate(createNoteSchema), async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { title, content } = req.body;

  const [note] = await db
    .insert(notes)
    .values({
      applicationId: id,
      userId: req.userId!,
      title: title || "Untitled Note",
      content,
    })
    .returning();

  res.status(201).json({ data: note });
});

// GET /api/applications/:id/notes
nestedRouter.get("/:id/notes", async (req, res) => {
  const { id } = idParams.parse(req.params);

  const results = await db
    .select()
    .from(notes)
    .where(and(eq(notes.applicationId, id), eq(notes.userId, req.userId!)))
    .orderBy(desc(notes.updatedAt));

  res.json({ data: results });
});

// ============================================
// Global routes: /api/notes/*
// ============================================

const globalRouter = Router();
globalRouter.use(authenticate);

// PATCH /api/notes/:noteId
globalRouter.patch("/:noteId", async (req, res) => {
  const { noteId } = noteIdParams.parse(req.params);
  const { title, content } = req.body;
  const updates: Record<string, any> = {};

  if (title !== undefined) updates.title = title;
  if (content !== undefined) updates.content = content;

  const [note] = await db
    .update(notes)
    .set(updates)
    .where(and(eq(notes.id, noteId), eq(notes.userId, req.userId!)))
    .returning();

  if (!note) {
    res.status(404).json({ error: "note not found" });
    return;
  }

  res.json({ data: note });
});

// DELETE /api/notes/:noteId
globalRouter.delete("/:noteId", async (req, res) => {
  const { noteId } = noteIdParams.parse(req.params);

  const result = await db
    .delete(notes)
    .where(and(eq(notes.id, noteId), eq(notes.userId, req.userId!)))
    .returning({ id: notes.id });

  if (result.length === 0) {
    res.status(404).json({ error: "note not found" });
    return;
  }

  res.json({ message: "note deleted" });
});

export { nestedRouter as noteRoutes, globalRouter as noteGlobalRoutes };