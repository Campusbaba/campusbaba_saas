import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { config } from "../config";

export class AppError extends Error {
  constructor(
    public statusCode: number,
    public message: string,
    public isOperational = true
  ) {
    super(message);
    Object.setPrototypeOf(this, AppError.prototype);
    Error.captureStackTrace(this, this.constructor);
  }
}

export const errorHandler = (
  err: Error | AppError,
  req: Request,
  res: Response,
  _next: NextFunction
) => {
  const isDev = config.app.nodeEnv === "development";

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      ...(isDev && { stack: err.stack }),
    });
  }

  // Body-parser errors (malformed JSON, payload too large) are client errors.
  const status = Number((err as any)?.status || (err as any)?.statusCode);
  if (status >= 400 && status < 500) {
    const type = String((err as any)?.type || "");
    return res.status(status).json({
      success: false,
      message:
        type === "entity.parse.failed"
          ? "Malformed JSON body"
          : type === "entity.too.large"
            ? "Request body is too large"
            : "Bad request",
    });
  }

  // Unexpected errors: log details server-side with a reference id; never leak internals to clients.
  const errorId = crypto.randomUUID();
  console.error(`❌ Unexpected error [${errorId}] ${req.method} ${req.originalUrl}:`, err);

  return res.status(500).json({
    success: false,
    message: "Something went wrong. Please try again.",
    errorId,
    ...(isDev && {
      error: err.message,
      stack: err.stack,
    }),
  });
};

export const notFoundHandler = (req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.originalUrl} not found`,
  });
};
