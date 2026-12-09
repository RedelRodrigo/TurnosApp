import { afterAll, describe, expect, it } from "bun:test"
import { eq, like } from "drizzle-orm"
import request from "supertest"
import { createApp } from "../src/app.js"
import { db } from "../src/db.js"
import { businesses, users } from "../src/db/schema.js"

const app = createApp()
const testPrefix = `req-${Date.now()}`

async function registerUser(suffix: string) {
  const email = `${testPrefix}-${suffix}@example.com`
  const res = await request(app)
    .post("/auth/register")
    .send({
      email,
      password: "Password123!",
      fullName: `User ${suffix}`,
    })
  const cookies = res.headers["set-cookie"] as unknown as string[]
  const cookie =
    cookies.find((c) => c.startsWith("turnos_session="))?.split(";")[0] ?? ""
  return { user: res.body.user as { id: string; email: string }, cookie }
}

afterAll(async () => {
  await db.delete(businesses).where(like(businesses.slug, `${testPrefix}%`))
  await db.delete(users).where(like(users.email, `${testPrefix}%`))
})

describe("Business creation requests & Admin approval", () => {
  it("blocks non-admin from direct business creation and enforces admin approval workflow", async () => {
    const requester = await registerUser("requester")
    const admin = await registerUser("admin")

    await db
      .update(users)
      .set({ isAdmin: true })
      .where(eq(users.id, admin.user.id))

    // 1. Usuario común no puede crear negocio directo
    const directRes = await request(app)
      .post("/businesses")
      .set("Cookie", requester.cookie)
      .send({ name: "Directo", slug: `${testPrefix}-direct` })
    expect(directRes.status).toBe(403)

    // 2. Usuario común no puede ver panel admin
    const adminListForbidden = await request(app)
      .get("/admin/business-requests")
      .set("Cookie", requester.cookie)
    expect(adminListForbidden.status).toBe(403)

    // 3. Usuario envía solicitud de empresa
    const reqRes = await request(app)
      .post("/business-requests")
      .set("Cookie", requester.cookie)
      .send({
        name: "Estudio Norte",
        slug: `${testPrefix}-norte`,
        notes: "CUIT 30-12345678-9",
      })
    expect(reqRes.status).toBe(201)
    expect(reqRes.body.request.status).toBe("PENDING")
    const requestId = reqRes.body.request.id as string

    // 4. Todavía no existe el negocio público
    const publicBefore = await request(app).get(
      `/businesses/${testPrefix}-norte/public`,
    )
    expect(publicBefore.status).toBe(404)

    // 5. Admin aprueba la solicitud -> se crea el negocio con requester como OWNER
    const approveRes = await request(app)
      .post(`/admin/business-requests/${requestId}/approve`)
      .set("Cookie", admin.cookie)
    expect(approveRes.status).toBe(200)
    expect(approveRes.body.request.status).toBe("APPROVED")
    expect(approveRes.body.business.slug).toBe(`${testPrefix}-norte`)

    const publicAfter = await request(app).get(
      `/businesses/${testPrefix}-norte/public`,
    )
    expect(publicAfter.status).toBe(200)
    expect(publicAfter.body.business.name).toBe("Estudio Norte")

    const myBusinesses = await request(app)
      .get("/businesses")
      .set("Cookie", requester.cookie)
    expect(myBusinesses.status).toBe(200)
    expect(myBusinesses.body.businesses).toHaveLength(1)
    expect(myBusinesses.body.businesses[0].role).toBe("OWNER")
  })
})
