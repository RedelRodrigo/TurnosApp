import { afterAll, describe, expect, it } from "bun:test"
import { like } from "drizzle-orm"
import request from "supertest"
import { createApp } from "../src/app.js"
import { db } from "../src/db.js"
import { users } from "../src/db/schema.js"

const app = createApp()
const testPrefix = `auth-test-${Date.now()}`

afterAll(async () => {
  await db.delete(users).where(like(users.email, `${testPrefix}%`))
})

describe("Auth endpoints (/auth)", () => {
  const email = `${testPrefix}-user@example.com`
  const password = "SuperSecretPassword123!"
  let sessionCookie = ""

  it("rejects unauthenticated GET /auth/me with 401", async () => {
    const res = await request(app).get("/auth/me")
    expect(res.status).toBe(401)
    expect(res.body.error.code).toBe("UNAUTHORIZED")
  })

  it("rejects invalid registration payload with 400", async () => {
    const res = await request(app).post("/auth/register").send({
      email: "not-an-email",
      password: "123",
      fullName: "",
    })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe("VALIDATION_ERROR")
  })

  it("registers a new user and sets httpOnly session cookie", async () => {
    const res = await request(app).post("/auth/register").send({
      email,
      password,
      fullName: "Ana Pérez",
      phone: "+54 9 11 1234-5678",
    })

    expect(res.status).toBe(201)
    expect(res.body.user.email).toBe(email)
    expect(res.body.user.fullName).toBe("Ana Pérez")
    expect(res.body.user.passwordHash).toBeUndefined()

    const cookies = res.headers["set-cookie"] as unknown as string[] | undefined
    expect(cookies).toBeDefined()
    const rawCookie = cookies?.find((c) => c.startsWith("turnos_session="))
    expect(rawCookie).toBeDefined()
    expect(rawCookie).toContain("HttpOnly")
    expect(rawCookie).toContain("SameSite=Lax")
    sessionCookie = rawCookie?.split(";")[0] ?? ""
  })

  it("rejects duplicate email registration with 409", async () => {
    const res = await request(app).post("/auth/register").send({
      email,
      password,
      fullName: "Otra Persona",
    })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe("EMAIL_EXISTS")
  })

  it("returns current user on GET /auth/me with valid cookie", async () => {
    const res = await request(app).get("/auth/me").set("Cookie", sessionCookie)

    expect(res.status).toBe(200)
    expect(res.body.user.email).toBe(email)
  })

  it("rejects invalid password on POST /auth/login with 401", async () => {
    const res = await request(app).post("/auth/login").send({
      email,
      password: "WrongPassword123",
    })
    expect(res.status).toBe(401)
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS")
  })

  it("logs in with valid credentials and rotates session cookie", async () => {
    const res = await request(app).post("/auth/login").send({
      email,
      password,
    })

    expect(res.status).toBe(200)
    expect(res.body.user.email).toBe(email)
    const cookies = res.headers["set-cookie"] as unknown as string[] | undefined
    const rawCookie = cookies?.find((c) => c.startsWith("turnos_session="))
    expect(rawCookie).toBeDefined()
    sessionCookie = rawCookie?.split(";")[0] ?? ""
  })

  it("revokes session on POST /auth/logout", async () => {
    const logoutRes = await request(app)
      .post("/auth/logout")
      .set("Cookie", sessionCookie)

    expect(logoutRes.status).toBe(204)

    const meRes = await request(app)
      .get("/auth/me")
      .set("Cookie", sessionCookie)

    expect(meRes.status).toBe(401)
  })
})
