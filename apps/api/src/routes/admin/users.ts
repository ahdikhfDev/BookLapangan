import { Router } from "express";
import { AppError, userCreateSchema, userUpdateSchema } from "@arenaku/shared";
import { prisma } from "../../lib/db.js";
import { newId } from "../../lib/ids.js";
import { requireRole } from "../../middleware/auth.js";
import { assertStrongPassword, hashPassword } from "../../services/auth.js";
import { auditFromRequest } from "../../services/audit.js";

export const usersRouter = Router();

usersRouter.get("/users", requireRole("admin"), async (_req, res) => {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
    },
  });
  res.json({ data: users });
});

usersRouter.post("/users", requireRole("admin"), async (req, res) => {
  const body = userCreateSchema.parse(req.body);
  assertStrongPassword(body.password);
  const exists = await prisma.user.findUnique({ where: { email: body.email } });
  if (exists) {
    throw new AppError("VALIDATION_ERROR", { message: "Email sudah terdaftar." });
  }
  const user = await prisma.user.create({
    data: {
      id: newId(),
      email: body.email,
      name: body.name,
      role: body.role,
      passwordHash: await hashPassword(body.password),
    },
    select: { id: true, email: true, name: true, role: true, isActive: true },
  });
  await auditFromRequest(req, {
    action: "user.create",
    entityType: "user",
    entityId: user.id,
    after: { email: user.email, role: user.role },
  });
  res.status(201).json({ data: user });
});

usersRouter.patch("/users/:id", requireRole("admin"), async (req, res) => {
  const body = userUpdateSchema.parse(req.body);
  const before = await prisma.user.findUnique({ where: { id: String(req.params.id) } });
  if (!before) throw new AppError("BOOKING_NOT_FOUND", { message: "User tidak ditemukan." });
  if (before.id === req.auth!.user.id && body.isActive === false) {
    throw new AppError("VALIDATION_ERROR", { message: "Tidak bisa menonaktifkan akun sendiri." });
  }
  const user = await prisma.user.update({
    where: { id: before.id },
    data: body,
    select: { id: true, email: true, name: true, role: true, isActive: true },
  });
  if (body.isActive === false) {
    await prisma.session.deleteMany({ where: { userId: user.id } });
  }
  await auditFromRequest(req, {
    action: "user.update",
    entityType: "user",
    entityId: user.id,
    before: { role: before.role, isActive: before.isActive, name: before.name },
    after: { role: user.role, isActive: user.isActive, name: user.name },
  });
  res.json({ data: user });
});
