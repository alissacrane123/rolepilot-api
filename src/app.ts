import express from "express";
import cors from "cors";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { profileRoutes } from "./modules/auth/profile.routes.js";
import { applicationRoutes } from "./modules/applications/application.routes.js";
import { meetingRoutes, meetingGlobalRoutes } from "./modules/meetings/meeting.routes.js";
import { noteRoutes, noteGlobalRoutes } from "./modules/notes/note.routes.js";
import { todoRoutes, todoGroupRoutes } from "./modules/todos/todo.routes.js";
import { errorHandler } from "./middleware/errorHandler.js";

export async function createApp() {
  const app = express();

  // ---- Global Middleware ----
  app.use(
    cors({
      origin: [
        "http://localhost:3000",
        "http://localhost:5173",
        process.env.FRONTEND_URL || "",
      ].filter(Boolean),
      credentials: true,
    })
  );

  app.use(express.json({ limit: "1mb" }));

  // Request logging
  app.use((req, _res, next) => {
    const start = Date.now();
    _res.on("finish", () => {
      const ms = Date.now() - start;
      console.log(`${req.method} ${req.originalUrl} ${_res.statusCode} ${ms}ms`);
    });
    next();
  });

  // ---- Health ----
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // ---- Routes ----
  app.use("/api/auth", authRoutes);
  app.use("/api/profile", profileRoutes);
  app.use("/api/applications", applicationRoutes);

  // Meetings: nested under applications + global
  // POST/GET /api/applications/:id/meetings
  // GET /api/meetings/upcoming
  // PATCH/DELETE /api/meetings/:meetingId
  app.use("/api/applications", meetingRoutes);
  app.use("/api/meetings", meetingGlobalRoutes);

  // Notes: nested under applications + global
  // POST/GET /api/applications/:id/notes
  // PATCH/DELETE /api/notes/:noteId
  app.use("/api/applications", noteRoutes);
  app.use("/api/notes", noteGlobalRoutes);

  // Todos + Todo Groups
  // POST/GET /api/todos, GET /api/todos/date/:date, etc.
  // POST/GET /api/todo-groups
  app.use("/api/todos", todoRoutes);
  app.use("/api/todo-groups", todoGroupRoutes);

  // ---- Error Handler (must be last) ----
  app.use(errorHandler);

  return app;
}