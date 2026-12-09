import { afterAll, describe, expect, it } from "bun:test"
import { eq, like } from "drizzle-orm"
import request from "supertest"
import { createApp } from "../src/app.js"
import { db } from "../src/db.js"
import { businesses, users } from "../src/db/schema.js"

const app = createApp()
const testPrefix = `idor-${Date.now()}`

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

describe("Multi-tenant isolation & IDOR protection", () => {
  it("prevents cross-business access, staff privilege escalation, and cross-client IDOR", async () => {
    const ownerA = await registerUser("owner-a")
    const staffA = await registerUser("staff-a")
    const ownerB = await registerUser("owner-b")
    const client1 = await registerUser("client-1")
    const client2 = await registerUser("client-2")

    await db
      .update(users)
      .set({ isAdmin: true })
      .where(eq(users.id, ownerA.user.id))
    await db
      .update(users)
      .set({ isAdmin: true })
      .where(eq(users.id, ownerB.user.id))

    // Owner A crea Negocio A
    const bizARes = await request(app)
      .post("/businesses")
      .set("Cookie", ownerA.cookie)
      .send({ name: "Negocio A", slug: `${testPrefix}-a` })
    expect(bizARes.status).toBe(201)
    const bizAId = bizARes.body.business.id as string
    const ownerAMemberId = bizARes.body.member.id as string

    // Owner A agrega Staff A
    const addStaffRes = await request(app)
      .post(`/businesses/${bizAId}/members`)
      .set("Cookie", ownerA.cookie)
      .send({ email: staffA.user.email, role: "STAFF" })
    expect(addStaffRes.status).toBe(201)
    const staffAMemberId = addStaffRes.body.member.id as string

    // Owner B crea Negocio B
    const bizBRes = await request(app)
      .post("/businesses")
      .set("Cookie", ownerB.cookie)
      .send({ name: "Negocio B", slug: `${testPrefix}-b` })
    expect(bizBRes.status).toBe(201)

    // 1. Owner B no puede leer ni modificar Negocio A
    const crossListServices = await request(app)
      .get(`/businesses/${bizAId}/services`)
      .set("Cookie", ownerB.cookie)
    expect(crossListServices.status).toBe(403)

    const crossCreateService = await request(app)
      .post(`/businesses/${bizAId}/services`)
      .set("Cookie", ownerB.cookie)
      .send({ name: "Hack", durationMinutes: 30, priceCents: 100 })
    expect(crossCreateService.status).toBe(403)

    // 2. Staff A no puede crear servicios ni agregar miembros
    const staffCreateService = await request(app)
      .post(`/businesses/${bizAId}/services`)
      .set("Cookie", staffA.cookie)
      .send({ name: "No permitido", durationMinutes: 30, priceCents: 100 })
    expect(staffCreateService.status).toBe(403)

    const staffAddMember = await request(app)
      .post(`/businesses/${bizAId}/members`)
      .set("Cookie", staffA.cookie)
      .send({ email: client2.user.email, role: "OWNER" })
    expect(staffAddMember.status).toBe(403)

    // Staff A no puede configurar horarios de Owner A
    const staffCreateOtherSchedule = await request(app)
      .post(`/businesses/${bizAId}/schedules`)
      .set("Cookie", staffA.cookie)
      .send({
        staffId: ownerAMemberId,
        dayOfWeek: 2,
        startTime: "09:00",
        endTime: "12:00",
      })
    expect(staffCreateOtherSchedule.status).toBe(403)

    // Owner A configura servicio y horario para Staff A
    const svcRes = await request(app)
      .post(`/businesses/${bizAId}/services`)
      .set("Cookie", ownerA.cookie)
      .send({ name: "Consulta", durationMinutes: 60, priceCents: 20000 })
    const serviceId = svcRes.body.service.id as string

    await request(app)
      .post(`/businesses/${bizAId}/schedules`)
      .set("Cookie", ownerA.cookie)
      .send({
        staffId: staffAMemberId,
        dayOfWeek: 2, // Martes
        startTime: "10:00",
        endTime: "13:00",
      })

    const availRes = await request(app).get(
      `/businesses/${testPrefix}-a/availability?serviceId=${serviceId}&date=2026-12-15&staffId=${staffAMemberId}`,
    )
    expect(availRes.status).toBe(200)
    const slot = availRes.body.slots[0] as { startsAt: string }

    // Client 1 reserva turno
    const apptRes = await request(app)
      .post("/appointments")
      .set("Cookie", client1.cookie)
      .send({
        businessId: bizAId,
        serviceId,
        staffId: staffAMemberId,
        startsAt: slot.startsAt,
      })
    expect(apptRes.status).toBe(201)
    const apptId = apptRes.body.appointment.id as string

    // 3. Client 2 no puede ver turnos del negocio ni el turno de Client 1
    const client2BizAppts = await request(app)
      .get(`/appointments?businessId=${bizAId}`)
      .set("Cookie", client2.cookie)
    expect(client2BizAppts.status).toBe(403)

    const client2OwnAppts = await request(app)
      .get("/appointments")
      .set("Cookie", client2.cookie)
    expect(client2OwnAppts.status).toBe(200)
    expect(client2OwnAppts.body.appointments).toHaveLength(0)

    // 4. Client 2 no puede cancelar el turno de Client 1 (IDOR)
    const client2Cancel = await request(app)
      .patch(`/appointments/${apptId}/status`)
      .set("Cookie", client2.cookie)
      .send({ status: "CANCELLED" })
    expect(client2Cancel.status).toBe(403)

    // 5. Client 1 no puede marcar su propio turno como COMPLETED
    const client1Complete = await request(app)
      .patch(`/appointments/${apptId}/status`)
      .set("Cookie", client1.cookie)
      .send({ status: "COMPLETED" })
    expect(client1Complete.status).toBe(403)

    // 6. Staff A sí puede marcarlo como COMPLETED
    const staffComplete = await request(app)
      .patch(`/appointments/${apptId}/status`)
      .set("Cookie", staffA.cookie)
      .send({ status: "COMPLETED" })
    expect(staffComplete.status).toBe(200)
    expect(staffComplete.body.appointment.status).toBe("COMPLETED")
  })
})
