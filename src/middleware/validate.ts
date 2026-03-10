// Middleware to validate request bodies

import { Request, Response, NextFunction } from "express";
import { ZodSchema, ZodError } from "zod";

// middleware factory — you give Zod schema, it returns a middleware function
export function validate(schema: ZodSchema) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      // validates & transforms
      // - handler receives clean, typed, validated data
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const message = err.errors
          .map((e) => `${e.path.join(".")}: ${e.message}`)
          .join(", ");
        res.status(400).json({ error: message });
        return;
      }
      next(err);
    }
  };
}