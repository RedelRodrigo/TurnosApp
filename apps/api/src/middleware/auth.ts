import { and, eq, gt } from "drizzle-orm"
import type { NextFunction, Request, Response } from "express"
import { db } from "../db.js"
import { sessions, users } from "../db/schema.js"
import { AppError } from "../lib/errors.js"
import { SESSION_COOKIE_NAME, hashSessionToken } from "../lib/session.js"

export interface AuthenticatedUser {
  id: string
  email: string
  fullName: string
  phone: string | null
  isAdmin: boolean
  createdAt: Date
}

export function isEnvAdminEmail(email: string): boolean {
  const raw = process.env.ADMIN_EMAILS ?? ""
  if (!raw.trim()) return false
  const list = raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
  return list.includes(email.toLowerCase())
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser
      sessionId?: string
    }
  }
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = req.cookies?.[SESSION_COOKIE_NAME]
  if (typeof token !== "string" || token.length === 0) {
    throw new AppError(401, "UNAUTHORIZED", "Autenticación requerida")
  }

  const tokenHash = hashSessionToken(token)
  const now = new Date()

  const rows = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
      phone: users.phone,
      isAdmin: users.isAdmin,
      createdAt: users.createdAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1)

  const record = rows[0]
  if (!record) {
    throw new AppError(401, "UNAUTHORIZED", "Sesión inválida o expirada")
  }

  req.sessionId = record.sessionId
  req.user = {
    id: record.userId,
    email: record.email,
    fullName: record.fullName,
    phone: record.phone,
    isAdmin: record.isAdmin || isEnvAdminEmail(record.email),
    createdAt: record.createdAt,
  }

  next()
}
