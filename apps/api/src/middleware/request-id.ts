import type { NextFunction, Request, Response } from "express";
import { newId } from "../lib/ids.js";

export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header("x-request-id");
  req.requestId = incoming && /^[\w.-]{1,64}$/.test(incoming) ? incoming : `req_${newId()}`;
  res.setHeader("X-Request-Id", req.requestId);
  next();
}
