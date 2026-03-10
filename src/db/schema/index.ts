// Database Schema

import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
  date,
  time,
  jsonb,
  index,
  uniqueIndex,
  unique,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// ============================================
// ENUMS
// ============================================

export const applicationStageEnum = pgEnum("application_stage", [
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

export const processingStatusEnum = pgEnum("processing_status", [
  "pending",
  "processing",
  "complete",
  "failed",
  "needs_text",
]);

export const experienceLevelEnum = pgEnum("experience_level", [
  "junior",
  "mid",
  "senior",
  "staff",
  "principal",
]);

export const remotePolicyEnum = pgEnum("remote_policy", [
  "remote",
  "hybrid",
  "onsite",
  "not_specified",
]);

export const locationTypeEnum = pgEnum("location_type", [
  "video",
  "phone",
  "onsite",
]);

export const meetingTypeEnum = pgEnum("meeting_type", [
  "phone_screen",
  "technical",
  "system_design",
  "behavioral",
  "hiring_manager",
  "culture_fit",
  "take_home",
  "panel",
  "other",
]);

export const meetingOutcomeEnum = pgEnum("meeting_outcome", [
  "pending",
  "passed",
  "failed",
  "unknown",
]);

export const coverLetterToneEnum = pgEnum("cover_letter_tone", [
  "professional",
  "conversational",
  "enthusiastic",
]);

export const todoPriorityEnum = pgEnum("todo_priority", [
  "1",
  "2",
  "3",
  "4",
]);

// ============================================
// USERS
// ============================================

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 255 }).notNull(),
    passwordHash: varchar("password_hash", { length: 255 }).notNull(),
    fullName: varchar("full_name", { length: 255 }).notNull(),
    resumeUrl: text("resume_url"),
    resumeText: text("resume_text"),
    skills: text("skills").array().default([]),
    experienceYears: integer("experience_years"),
    targetRole: varchar("target_role", { length: 255 }),
    targetSalaryMin: integer("target_salary_min"),
    targetSalaryMax: integer("target_salary_max"),
    preferredLocations: text("preferred_locations").array().default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex("users_email_idx").on(table.email)]
);

// ============================================
// JOB APPLICATIONS (lifecycle only)
// ============================================

export const jobApplications = pgTable(
  "job_applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    jobUrl: text("job_url"),
    rawPostingText: text("raw_posting_text"),
    companyName: varchar("company_name", { length: 255 }),
    roleTitle: varchar("role_title", { length: 255 }),
    currentStage: applicationStageEnum("current_stage")
      .notNull()
      .default("saved"),
    processingStatus: processingStatusEnum("processing_status")
      .notNull()
      .default("pending"),
    appliedAt: timestamp("applied_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("job_applications_user_id_idx").on(table.userId),
    index("job_applications_current_stage_idx").on(table.currentStage),
  ]
);

// ============================================
// JOB ANALYSIS (AI-extracted facts about the job)
// ============================================

export const jobAnalysis = pgTable(
  "job_analysis",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => jobApplications.id, { onDelete: "cascade" }),
    companySummary: text("company_summary"),
    roleSummary: text("role_summary"),
    requiredSkills: jsonb("required_skills").default([]),
    niceToHaveSkills: jsonb("nice_to_have_skills").default([]),
    keyTechnologies: jsonb("key_technologies").default([]),
    experienceLevel: experienceLevelEnum("experience_level"),
    salaryRange: varchar("salary_range", { length: 100 }),
    location: varchar("location", { length: 255 }),
    remotePolicy: remotePolicyEnum("remote_policy").default("not_specified"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("job_analysis_application_id_idx").on(table.applicationId),
  ]
);

// ============================================
// APPLICATION MATCH (your profile vs the job)
// ============================================

export const applicationMatch = pgTable(
  "application_match",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => jobApplications.id, { onDelete: "cascade" }),
    matchScore: integer("match_score"),
    matchingStrengths: jsonb("matching_strengths").default([]),
    potentialGaps: jsonb("potential_gaps").default([]),
    interviewFocusAreas: jsonb("interview_focus_areas").default([]),
    suggestedTalkingPoints: jsonb("suggested_talking_points").default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("application_match_application_id_idx").on(
      table.applicationId
    ),
  ]
);

// ============================================
// STAGE HISTORY (immutable audit log)
// ============================================

export const stageHistory = pgTable(
  "stage_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => jobApplications.id, { onDelete: "cascade" }),
    fromStage: applicationStageEnum("from_stage"),
    toStage: applicationStageEnum("to_stage").notNull(),
    notes: text("notes"),
    movedAt: timestamp("moved_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("stage_history_application_id_idx").on(table.applicationId),
    index("stage_history_moved_at_idx").on(table.applicationId, table.movedAt),
  ]
);

// ============================================
// COVER LETTERS (versioned, with unique constraint)
// ============================================

export const coverLetters = pgTable(
  "cover_letters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => jobApplications.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    version: integer("version").notNull().default(1),
    tone: coverLetterToneEnum("tone").notNull().default("professional"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("cover_letters_application_id_idx").on(table.applicationId),
    unique("cover_letters_app_version_unique").on(
      table.applicationId,
      table.version
    ),
  ]
);

// ============================================
// MEETINGS
// ============================================

export const meetings = pgTable(
  "meetings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => jobApplications.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    stage: applicationStageEnum("stage").notNull(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    durationMinutes: integer("duration_minutes"),
    timezone: varchar("timezone", { length: 50 }),
    locationType: locationTypeEnum("location_type").default("video"),
    locationDetails: text("location_details"),
    meetingType: meetingTypeEnum("meeting_type"),
    contactName: varchar("contact_name", { length: 255 }),
    contactTitle: varchar("contact_title", { length: 255 }),
    prepNotes: text("prep_notes"),
    postNotes: text("post_notes"),
    outcome: meetingOutcomeEnum("outcome"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("meetings_application_id_idx").on(table.applicationId),
    index("meetings_user_id_idx").on(table.userId),
    index("meetings_scheduled_at_idx").on(table.scheduledAt),
  ]
);

// ============================================
// NOTES
// ============================================

export const notes = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => jobApplications.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Untitled Note"),
    content: text("content"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("notes_application_id_idx").on(table.applicationId),
    index("notes_user_id_idx").on(table.userId),
  ]
);

// ============================================
// TODO GROUPS
// ============================================

export const todoGroups = pgTable(
  "todo_groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 255 }).notNull(),
    color: varchar("color", { length: 7 }).default("#6366f1"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("todo_groups_user_id_idx").on(table.userId)]
);

// ============================================
// TODOS
// ============================================

export const todos = pgTable(
  "todos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id").references(
      () => jobApplications.id,
      { onDelete: "set null" }
    ),
    groupId: uuid("group_id").references(() => todoGroups.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    description: text("description"),
    completed: boolean("completed").notNull().default(false),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    priority: integer("priority").notNull().default(3),
    dueDate: date("due_date"),
    dueTime: time("due_time"),
    reminderAt: timestamp("reminder_at", { withTimezone: true }),
    shouldCarryOver: boolean("should_carry_over").notNull().default(true),
    isRecurring: boolean("is_recurring").notNull().default(false),
    recurrenceRule: jsonb("recurrence_rule"),
    notify: boolean("notify").notNull().default(false),
    notifyMinutesBefore: integer("notify_minutes_before").default(15),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("todos_user_id_idx").on(table.userId),
    index("todos_application_id_idx").on(table.applicationId),
    index("todos_group_id_idx").on(table.groupId),
    index("todos_due_date_idx").on(table.dueDate),
    index("todos_completed_idx").on(table.userId, table.completed),
  ]
);

// ============================================
// SAVED JOB LISTINGS (future feature)
// ============================================

export const savedJobListings = pgTable(
  "saved_job_listings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sourceUrl: text("source_url").notNull(),
    title: varchar("title", { length: 255 }),
    company: varchar("company", { length: 255 }),
    matchScore: integer("match_score"),
    matchReasoning: text("match_reasoning"),
    discoveredAt: timestamp("discovered_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("saved_job_listings_user_id_idx").on(table.userId)]
);

// ============================================
// RELATIONS
// ============================================

export const usersRelations = relations(users, ({ many }) => ({
  applications: many(jobApplications),
  meetings: many(meetings),
  notes: many(notes),
  todoGroups: many(todoGroups),
  todos: many(todos),
}));

export const jobApplicationsRelations = relations(
  jobApplications,
  ({ one, many }) => ({
    user: one(users, {
      fields: [jobApplications.userId],
      references: [users.id],
    }),
    analysis: one(jobAnalysis),
    match: one(applicationMatch),
    stageHistory: many(stageHistory),
    coverLetters: many(coverLetters),
    meetings: many(meetings),
    notes: many(notes),
    todos: many(todos),
  })
);

export const jobAnalysisRelations = relations(jobAnalysis, ({ one }) => ({
  application: one(jobApplications, {
    fields: [jobAnalysis.applicationId],
    references: [jobApplications.id],
  }),
}));

export const applicationMatchRelations = relations(
  applicationMatch,
  ({ one }) => ({
    application: one(jobApplications, {
      fields: [applicationMatch.applicationId],
      references: [jobApplications.id],
    }),
  })
);

export const stageHistoryRelations = relations(stageHistory, ({ one }) => ({
  application: one(jobApplications, {
    fields: [stageHistory.applicationId],
    references: [jobApplications.id],
  }),
}));

export const coverLettersRelations = relations(coverLetters, ({ one }) => ({
  application: one(jobApplications, {
    fields: [coverLetters.applicationId],
    references: [jobApplications.id],
  }),
}));

export const meetingsRelations = relations(meetings, ({ one }) => ({
  application: one(jobApplications, {
    fields: [meetings.applicationId],
    references: [jobApplications.id],
  }),
  user: one(users, {
    fields: [meetings.userId],
    references: [users.id],
  }),
}));

export const notesRelations = relations(notes, ({ one }) => ({
  application: one(jobApplications, {
    fields: [notes.applicationId],
    references: [jobApplications.id],
  }),
  user: one(users, {
    fields: [notes.userId],
    references: [users.id],
  }),
}));

export const todoGroupsRelations = relations(todoGroups, ({ one, many }) => ({
  user: one(users, {
    fields: [todoGroups.userId],
    references: [users.id],
  }),
  todos: many(todos),
}));

export const todosRelations = relations(todos, ({ one }) => ({
  user: one(users, { fields: [todos.userId], references: [users.id] }),
  application: one(jobApplications, {
    fields: [todos.applicationId],
    references: [jobApplications.id],
  }),
  group: one(todoGroups, {
    fields: [todos.groupId],
    references: [todoGroups.id],
  }),
}));