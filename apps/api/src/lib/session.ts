import { createHash, randomBytes } from "node:crypto"
import type { CookieOptions } from "express"

export const SESSION_COOKIE_NAME = "turnos_session"
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7 // 7 días

export function generateSessionToken(): string {
  return randomBytes(32).toString("hex")
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

export function getSessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_MS,
  }
}
