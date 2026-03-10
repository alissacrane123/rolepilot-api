import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/index.js";
import { todos, todoGroups, jobApplications } from "../../db/schema/index.js";
import { eq, and, desc, asc, lte, gte, or, ilike, isNull } from "drizzle-orm";
import { authenticate } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";

// ---- Schemas ----

const createTodoSchema = z.object({
  title: z.string().min(1, "title is required"),
  description: z.string().optional(),
  application_id: z.string().uuid().optional(),
  group_id: z.string().uuid().optional(),
  priority: z.number().min(1).max(4).default(3),
  due_date: z.string().optional(),
  due_time: z.string().optional(),
  reminder_at: z.string().optional(),
  should_carry_over: z.boolean().default(true),
  is_recurring: z.boolean().default(false),
  recurrence_rule: z.any().optional(),
  notify: z.boolean().default(false),
  notify_minutes_before: z.number().default(15),
});

const createGroupSchema = z.object({
  name: z.string().min(1, "name is required"),
  color: z.string().default("#6366f1"),
});

const todoIdParams = z.object({ todoId: z.string().uuid() });
const groupIdParams = z.object({ groupId: z.string().uuid() });
const dateParams = z.object({ date: z.string() });

// ---- Helper ----

async function getTodoWithJoins(todoId: string, userId: string) {
  const [result] = await db
    .select({
      todo: todos,
      groupName: todoGroups.name,
      groupColor: todoGroups.color,
      companyName: jobApplications.companyName,
      roleTitle: jobApplications.roleTitle,
    })
    .from(todos)
    .leftJoin(todoGroups, eq(todos.groupId, todoGroups.id))
    .leftJoin(jobApplications, eq(todos.applicationId, jobApplications.id))
    .where(and(eq(todos.id, todoId), eq(todos.userId, userId)))
    .limit(1);

  if (!result) return null;

  return {
    ...result.todo,
    group_name: result.groupName,
    group_color: result.groupColor,
    company_name: result.companyName,
    role_title: result.roleTitle,
  };
}

// ============================================
// Todo routes: /api/todos/*
// ============================================

const todoRouter = Router();
todoRouter.use(authenticate);

// POST /api/todos
todoRouter.post("/", validate(createTodoSchema), async (req, res) => {
  const body = req.body;

  const [todo] = await db
    .insert(todos)
    .values({
      userId: req.userId!,
      applicationId: body.application_id,
      groupId: body.group_id,
      title: body.title,
      description: body.description,
      priority: body.priority,
      dueDate: body.due_date,
      dueTime: body.due_time,
      reminderAt: body.reminder_at ? new Date(body.reminder_at) : null,
      shouldCarryOver: body.should_carry_over,
      isRecurring: body.is_recurring,
      recurrenceRule: body.recurrence_rule,
      notify: body.notify,
      notifyMinutesBefore: body.notify_minutes_before,
    })
    .returning();

  const enriched = await getTodoWithJoins(todo.id, req.userId!);
  res.status(201).json({ data: enriched });
});

// GET /api/todos
todoRouter.get("/", async (req, res) => {
  const q = req.query;
  const conditions: any[] = [eq(todos.userId, req.userId!)];

  if (q.completed !== undefined) {
    conditions.push(eq(todos.completed, q.completed === "true"));
  }
  if (q.application_id) {
    conditions.push(eq(todos.applicationId, q.application_id as string));
  }
  if (q.group_id) {
    conditions.push(eq(todos.groupId, q.group_id as string));
  }
if (q.due_date) {
  conditions.push(
    or(
      eq(todos.dueDate, q.due_date as string),
      and(
        eq(todos.shouldCarryOver, true),
        eq(todos.completed, false),
        or(
          lte(todos.dueDate, q.due_date as string),
          isNull(todos.dueDate)
        )
      )
    )!
  );
}
  if (q.due_before) {
    conditions.push(lte(todos.dueDate, q.due_before as string));
  }
  if (q.due_after) {
    conditions.push(gte(todos.dueDate, q.due_after as string));
  }
  if (q.search) {
    const term = `%${q.search}%`;
    conditions.push(or(ilike(todos.title, term), ilike(todos.description, term))!);
  }
  if (q.include_reminders !== "true") {
    conditions.push(or(isNull(todos.reminderAt), lte(todos.reminderAt, new Date()))!);
  }

  const results = await db
    .select({
      todo: todos,
      groupName: todoGroups.name,
      groupColor: todoGroups.color,
      companyName: jobApplications.companyName,
      roleTitle: jobApplications.roleTitle,
    })
    .from(todos)
    .leftJoin(todoGroups, eq(todos.groupId, todoGroups.id))
    .leftJoin(jobApplications, eq(todos.applicationId, jobApplications.id))
    .where(and(...conditions))
    .orderBy(asc(todos.completed), asc(todos.priority), asc(todos.dueDate), desc(todos.createdAt));

  const data = results.map((r) => ({
    ...r.todo,
    group_name: r.groupName,
    group_color: r.groupColor,
    company_name: r.companyName,
    role_title: r.roleTitle,
  }));

  res.json({ data });
});

// GET /api/todos/date/:date
todoRouter.get("/date/:date", async (req, res) => {
  const { date } = dateParams.parse(req.params);

  const results = await db
    .select({
      todo: todos,
      groupName: todoGroups.name,
      groupColor: todoGroups.color,
      companyName: jobApplications.companyName,
      roleTitle: jobApplications.roleTitle,
    })
    .from(todos)
    .leftJoin(todoGroups, eq(todos.groupId, todoGroups.id))
    .leftJoin(jobApplications, eq(todos.applicationId, jobApplications.id))
    .where(
      and(
        eq(todos.userId, req.userId!),
        or(
          eq(todos.dueDate, date),
          and(eq(todos.shouldCarryOver, true), eq(todos.completed, false), lte(todos.dueDate, date))
        ),
        or(isNull(todos.reminderAt), lte(todos.reminderAt, new Date()))
      )
    )
    .orderBy(asc(todos.completed), asc(todos.priority), asc(todos.dueTime));

  const data = results.map((r) => ({
    ...r.todo,
    group_name: r.groupName,
    group_color: r.groupColor,
    company_name: r.companyName,
    role_title: r.roleTitle,
  }));

  res.json({ data });
});

// PATCH /api/todos/:todoId
todoRouter.patch("/:todoId", async (req, res) => {
  const { todoId } = todoIdParams.parse(req.params);
  const body = req.body;
  const updates: Record<string, any> = {};

  if (body.title !== undefined) updates.title = body.title;
  if (body.description !== undefined) updates.description = body.description;
  if (body.application_id !== undefined) updates.applicationId = body.application_id;
  if (body.group_id !== undefined) updates.groupId = body.group_id;
  if (body.priority !== undefined) updates.priority = body.priority;
  if (body.due_date !== undefined) updates.dueDate = body.due_date;
  if (body.due_time !== undefined) updates.dueTime = body.due_time;
  if (body.reminder_at !== undefined) updates.reminderAt = body.reminder_at ? new Date(body.reminder_at) : null;
  if (body.should_carry_over !== undefined) updates.shouldCarryOver = body.should_carry_over;
  if (body.is_recurring !== undefined) updates.isRecurring = body.is_recurring;
  if (body.recurrence_rule !== undefined) updates.recurrenceRule = body.recurrence_rule;
  if (body.notify !== undefined) updates.notify = body.notify;
  if (body.notify_minutes_before !== undefined) updates.notifyMinutesBefore = body.notify_minutes_before;

  if (body.completed !== undefined) {
    updates.completed = body.completed;
    updates.completedAt = body.completed ? new Date() : null;
  }

  const [todo] = await db
    .update(todos)
    .set(updates)
    .where(and(eq(todos.id, todoId), eq(todos.userId, req.userId!)))
    .returning();

  if (!todo) {
    res.status(404).json({ error: "todo not found" });
    return;
  }

  const enriched = await getTodoWithJoins(todo.id, req.userId!);
  res.json({ data: enriched });
});

// PATCH /api/todos/:todoId/toggle
todoRouter.patch("/:todoId/toggle", async (req, res) => {
  const { todoId } = todoIdParams.parse(req.params);

  const [current] = await db
    .select()
    .from(todos)
    .where(and(eq(todos.id, todoId), eq(todos.userId, req.userId!)))
    .limit(1);

  if (!current) {
    res.status(404).json({ error: "todo not found" });
    return;
  }

  const newCompleted = !current.completed;

  await db
    .update(todos)
    .set({ completed: newCompleted, completedAt: newCompleted ? new Date() : null })
    .where(eq(todos.id, todoId));

  const enriched = await getTodoWithJoins(todoId, req.userId!);
  res.json({ data: enriched });
});

// DELETE /api/todos/:todoId
todoRouter.delete("/:todoId", async (req, res) => {
  const { todoId } = todoIdParams.parse(req.params);

  const result = await db
    .delete(todos)
    .where(and(eq(todos.id, todoId), eq(todos.userId, req.userId!)))
    .returning({ id: todos.id });

  if (result.length === 0) {
    res.status(404).json({ error: "todo not found" });
    return;
  }

  res.json({ message: "todo deleted" });
});

// ============================================
// Todo Group routes: /api/todo-groups/*
// ============================================

const groupRouter = Router();
groupRouter.use(authenticate);

// POST /api/todo-groups
groupRouter.post("/", validate(createGroupSchema), async (req, res) => {
  const [group] = await db
    .insert(todoGroups)
    .values({
      userId: req.userId!,
      name: req.body.name,
      color: req.body.color,
    })
    .returning();

  res.status(201).json({ data: group });
});

// GET /api/todo-groups
groupRouter.get("/", async (req, res) => {
  const groups = await db
    .select()
    .from(todoGroups)
    .where(eq(todoGroups.userId, req.userId!))
    .orderBy(asc(todoGroups.name));

  res.json({ data: groups });
});

// PATCH /api/todo-groups/:groupId
groupRouter.patch("/:groupId", async (req, res) => {
  const { groupId } = groupIdParams.parse(req.params);
  const updates: Record<string, any> = {};
  if (req.body.name !== undefined) updates.name = req.body.name;
  if (req.body.color !== undefined) updates.color = req.body.color;

  const [group] = await db
    .update(todoGroups)
    .set(updates)
    .where(and(eq(todoGroups.id, groupId), eq(todoGroups.userId, req.userId!)))
    .returning();

  if (!group) {
    res.status(404).json({ error: "group not found" });
    return;
  }

  res.json({ data: group });
});

// DELETE /api/todo-groups/:groupId
groupRouter.delete("/:groupId", async (req, res) => {
  const { groupId } = groupIdParams.parse(req.params);

  const result = await db
    .delete(todoGroups)
    .where(and(eq(todoGroups.id, groupId), eq(todoGroups.userId, req.userId!)))
    .returning({ id: todoGroups.id });

  if (result.length === 0) {
    res.status(404).json({ error: "group not found" });
    return;
  }

  res.json({ message: "group deleted" });
});

export { todoRouter as todoRoutes, groupRouter as todoGroupRoutes };