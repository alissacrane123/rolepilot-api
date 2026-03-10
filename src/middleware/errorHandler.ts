// Error handler middleware
// - Any error that isn't explicitly handled by a route ends up here

import { Request, Response, NextFunction } from "express";

export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  console.error("Unhandled error:", err);

  const statusCode = (err as any).statusCode || 500;
  const message =
    process.env.NODE_ENV === "production"
      ? "internal server error"
      : err.message;

  res.status(statusCode).json({ error: message });
}