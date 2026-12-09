import { LoginSchema, RegisterSchema, type UserResponse } from "@turnos/shared"
import { eq } from "drizzle-orm"
import { Router } from "express"
import { db } from "../db.js"
import { sessions, users } from "../db/schema.js"
import { AppError } from "../lib/errors.js"
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  generateSessionToken,
  getSessionCookieOptions,
  hashSessionToken,
} from "../lib/session.js"
import { parseSchema } from "../lib/validate.js"
import { isEnvAdminEmail, requireAuth } from "../middleware/auth.js"
import { authRateLimiter } from "../middleware/rateLimit.js"

export const authRouter = Router()

function toUserResponse(user: {
  id: string
  email: string
  fullName: string
  phone: string | null
  isAdmin: boolean
  createdAt: Date
}): UserResponse {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    isAdmin: user.isAdmin || isEnvAdminEmail(user.email),
    createdAt: user.createdAt.toISOString(),
  }
}

async function createSessionForUser(userId: string): Promise<string> {
  const token = generateSessionToken()
  const tokenHash = hashSessionToken(token)
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS)

  await db.insert(sessions).values({
    userId,
    tokenHash,
    expiresAt,
  })

  return token
}

authRouter.post("/register", authRateLimiter, async (req, res) => {
  const input = parseSchema(RegisterSchema, req.body)

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1)

  if (existing.length > 0) {
    throw new AppError(
      409,
      "EMAIL_EXISTS",
      "Ya existe una cuenta con ese email",
    )
  }

  const passwordHash = await Bun.password.hash(input.password, {
    algorithm: "argon2id",
  })

  const [created] = await db
    .insert(users)
    .values({
      email: input.email,
      passwordHash,
      fullName: input.fullName,
      phone: input.phone ?? null,
    })
    .returning()

  if (!created) {
    throw new AppError(500, "INTERNAL_ERROR", "No se pudo crear el usuario")
  }

  const token = await createSessionForUser(created.id)
  res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions())
  res.status(201).json({ user: toUserResponse(created) })
})

authRouter.post("/login", authRateLimiter, async (req, res) => {
  const input = parseSchema(LoginSchema, req.body)

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1)

  if (!user) {
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      "Email o contraseña incorrectos",
    )
  }

  const valid = await Bun.password.verify(input.password, user.passwordHash)
  if (!valid) {
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      "Email o contraseña incorrectos",
    )
  }

  const token = await createSessionForUser(user.id)
  res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions())
  res.status(200).json({ user: toUserResponse(user) })
})

authRouter.post("/logout", async (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE_NAME]
  if (typeof token === "string" && token.length > 0) {
    const tokenHash = hashSessionToken(token)
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash))
  }

  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  })
  res.status(204).send()
})

authRouter.get("/me", requireAuth, async (req, res) => {
  if (!req.user) {
    throw new AppError(401, "UNAUTHORIZED", "Autenticación requerida")
  }
  res.status(200).json({ user: toUserResponse(req.user) })
})
