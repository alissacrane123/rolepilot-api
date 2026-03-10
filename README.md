# RolePilot API

AI-powered job application tracker. Built with Express, Drizzle ORM, PostgreSQL, and Claude AI.

## Stack

- **Runtime:** Node.js + TypeScript
- **Framework:** Express 5
- **Database:** PostgreSQL with Drizzle ORM
- **Validation:** Zod
- **Auth:** JWT + bcrypt
- **AI:** Anthropic Claude API

## Getting Started

### Prerequisites

- Node.js 20+
- PostgreSQL
- [Anthropic API key](https://console.anthropic.com/)
- poppler for PDF text extraction: `brew install poppler`

### Setup

```bash
git clone https://github.com/alissacrane123/rolepilot-api.git
cd rolepilot-api
npm install
```

Create your `.env`:

```bash
cp .env.example .env
```

```
DATABASE_URL=postgres://localhost:5432/rolepilot2?sslmode=disable
JWT_SECRET=change-this-to-a-random-string
ANTHROPIC_API_KEY=sk-ant-your-key-here
CLAUDE_MODEL=claude-sonnet-4-20250514
PORT=8080
NODE_ENV=development
```

Create the database and push the schema:

```bash
createdb rolepilot2
npx drizzle-kit push
```

Start the dev server:

```bash
npm run dev
```

## Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server with hot reload |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled production build |
| `npx drizzle-kit push` | Push schema changes to database |
| `npx drizzle-kit generate` | Generate SQL migration files |
| `npx drizzle-kit migrate` | Run pending migrations |
| `npx drizzle-kit studio` | Open Drizzle Studio (visual DB browser) |

## Project Structure

```
src/
├── server.ts                              # Entry point, graceful shutdown
├── app.ts                                 # Express app, middleware chain, route mounting
├── db/
│   ├── index.ts                           # Connection pool
│   └── schema/
│       └── index.ts                       # All tables, enums, relations (Drizzle)
├── middleware/
│   ├── auth.ts                            # JWT verification + token signing
│   ├── validate.ts                        # Zod request body validation
│   └── errorHandler.ts                    # Global error handler
├── modules/
│   ├── auth/
│   │   ├── auth.routes.ts                 # POST /register, /login
│   │   └── profile.routes.ts              # GET/PATCH /profile, resume upload
│   ├── applications/
│   │   └── application.routes.ts          # CRUD, stages, AI extraction, cover letters
│   ├── meetings/
│   │   └── meeting.routes.ts              # CRUD, upcoming meetings
│   ├── notes/
│   │   └── note.routes.ts                 # CRUD per application
│   └── todos/
│       └── todo.routes.ts                 # CRUD, groups, filtering, date queries
└── services/
    └── ai.ts                              # Claude API (extraction + cover letter)
```

## API Endpoints

### Auth (public)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Create account |
| POST | `/api/auth/login` | Login, returns JWT |

### Profile (requires auth)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/profile` | Get your profile |
| PATCH | `/api/profile` | Update skills, experience, preferences |
| POST | `/api/profile/resume` | Upload resume file (PDF, TXT, MD) |
| POST | `/api/profile/resume/text` | Paste resume text |

### Applications (requires auth)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/applications` | Create application (triggers AI analysis) |
| GET | `/api/applications` | List all applications |
| GET | `/api/applications/board` | Board view grouped by stage |
| GET | `/api/applications/{id}` | Application detail with analysis + match |
| PATCH | `/api/applications/{id}/stage` | Move stage (optional: create meeting) |
| POST | `/api/applications/{id}/reanalyze` | Re-run AI analysis |
| GET | `/api/applications/{id}/history` | Stage transition history |
| POST | `/api/applications/{id}/cover-letter` | Generate cover letter |
| GET | `/api/applications/{id}/cover-letters` | List cover letter versions |

### Meetings (requires auth)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/applications/{id}/meetings` | Add meeting to application |
| GET | `/api/applications/{id}/meetings` | List meetings for application |
| GET | `/api/meetings/upcoming` | All upcoming meetings |
| PATCH | `/api/meetings/{meetingId}` | Update meeting |
| DELETE | `/api/meetings/{meetingId}` | Delete meeting |

### Notes (requires auth)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/applications/{id}/notes` | Create note |
| GET | `/api/applications/{id}/notes` | List notes for application |
| PATCH | `/api/notes/{noteId}` | Update note |
| DELETE | `/api/notes/{noteId}` | Delete note |

### Todos (requires auth)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/todos` | Create todo |
| GET | `/api/todos` | List todos (filterable) |
| GET | `/api/todos/date/{date}` | Todos for a date + carried over |
| PATCH | `/api/todos/{todoId}` | Update todo |
| PATCH | `/api/todos/{todoId}/toggle` | Toggle complete |
| DELETE | `/api/todos/{todoId}` | Delete todo |
| POST | `/api/todo-groups` | Create group |
| GET | `/api/todo-groups` | List groups |
| PATCH | `/api/todo-groups/{groupId}` | Update group |
| DELETE | `/api/todo-groups/{groupId}` | Delete group |

**Todo query params:** `?completed=true&group_id=xxx&application_id=xxx&due_date=2026-03-10&due_before=2026-03-15&due_after=2026-03-01&search=interview&include_reminders=true`

## Database Schema

The schema is defined in `src/db/schema/index.ts` using Drizzle ORM. Key design decisions:

**Split tables for job applications:**
- `job_applications` — lifecycle data (stage, timestamps, raw posting text)
- `job_analysis` — AI-extracted facts about the job (skills, salary, remote policy)
- `application_match` — your profile vs the job (match score, strengths, gaps)

This prevents AI processing bugs from corrupting application data. Each table changes for one reason only.

**Enum constraints** on all enumerated fields (`application_stage`, `processing_status`, `experience_level`, `remote_policy`, `location_type`, `meeting_type`, `meeting_outcome`, `cover_letter_tone`). PostgreSQL rejects invalid values at the database level.

**Unique constraint** on `cover_letters(application_id, version)` prevents duplicate versions.

```mermaid
erDiagram
    users {
        UUID id PK
        VARCHAR email UK
        VARCHAR password_hash
        VARCHAR full_name
        TEXT resume_url
        TEXT resume_text
        TEXT[] skills
        INTEGER experience_years
        VARCHAR target_role
        INTEGER target_salary_min
        INTEGER target_salary_max
        TEXT[] preferred_locations
    }

    job_applications {
        UUID id PK
        UUID user_id FK
        TEXT job_url
        TEXT raw_posting_text
        VARCHAR company_name
        VARCHAR role_title
        ENUM current_stage
        ENUM processing_status
        TIMESTAMPTZ applied_at
    }

    job_analysis {
        UUID id PK
        UUID application_id FK UK
        TEXT company_summary
        TEXT role_summary
        JSONB required_skills
        JSONB nice_to_have_skills
        JSONB key_technologies
        ENUM experience_level
        VARCHAR salary_range
        VARCHAR location
        ENUM remote_policy
    }

    application_match {
        UUID id PK
        UUID application_id FK UK
        INTEGER match_score
        JSONB matching_strengths
        JSONB potential_gaps
        JSONB interview_focus_areas
        JSONB suggested_talking_points
    }

    stage_history {
        UUID id PK
        UUID application_id FK
        ENUM from_stage
        ENUM to_stage
        TEXT notes
        TIMESTAMPTZ moved_at
    }

    cover_letters {
        UUID id PK
        UUID application_id FK
        TEXT content
        INTEGER version
        ENUM tone
        TIMESTAMPTZ created_at
    }

    meetings {
        UUID id PK
        UUID application_id FK
        UUID user_id FK
        ENUM stage
        TIMESTAMPTZ scheduled_at
        INTEGER duration_minutes
        VARCHAR timezone
        ENUM location_type
        TEXT location_details
        ENUM meeting_type
        VARCHAR contact_name
        VARCHAR contact_title
        TEXT prep_notes
        TEXT post_notes
        ENUM outcome
    }

    notes {
        UUID id PK
        UUID application_id FK
        UUID user_id FK
        TEXT title
        TEXT content
    }

    todo_groups {
        UUID id PK
        UUID user_id FK
        VARCHAR name
        VARCHAR color
    }

    todos {
        UUID id PK
        UUID user_id FK
        UUID application_id FK
        UUID group_id FK
        TEXT title
        TEXT description
        BOOLEAN completed
        INTEGER priority
        DATE due_date
        TIME due_time
        TIMESTAMPTZ reminder_at
        BOOLEAN should_carry_over
        BOOLEAN is_recurring
        JSONB recurrence_rule
    }

    users ||--o{ job_applications : "has many"
    users ||--o{ meetings : "has many"
    users ||--o{ notes : "has many"
    users ||--o{ todo_groups : "has many"
    users ||--o{ todos : "has many"
    job_applications ||--|| job_analysis : "has one"
    job_applications ||--|| application_match : "has one"
    job_applications ||--o{ stage_history : "has many"
    job_applications ||--o{ cover_letters : "has many"
    job_applications ||--o{ meetings : "has many"
    job_applications ||--o{ notes : "has many"
    job_applications ||--o{ todos : "has many"
    todo_groups ||--o{ todos : "has many"
```

## Architecture Decisions

Documented in detail in `SYSTEM_DESIGN_CHECKLIST.md`. Key choices:

- **Express over Fastify/NestJS** — minimal framework to understand middleware chain, error propagation, request lifecycle from first principles
- **Drizzle over Prisma** — type-safe query builder that generates visible SQL, composes dynamic WHERE clauses cleanly
- **Zod validation** — runtime validation with TypeScript type inference, reusable middleware pattern
- **Split application tables** — separates lifecycle, AI analysis, and match data for independent updates
- **Enum constraints** — PostgreSQL rejects invalid values even if application code has bugs
- **Background AI processing** — respond immediately, process async, frontend polls for completion
- **Domain module structure** — each feature is self-contained, maps to future service boundaries
