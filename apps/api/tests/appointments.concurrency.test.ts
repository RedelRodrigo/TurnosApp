import { afterAll, describe, expect, it } from "bun:test"
import { eq, like } from "drizzle-orm"
import request from "supertest"
import { createApp } from "../src/app.js"
import { db } from "../src/db.js"
import { businesses, users } from "../src/db/schema.js"
import { mailer } from "../src/services/mailer.js"

const app = createApp()
const testPrefix = `conc-${Date.now()}`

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
  return { user: res.body.user, cookie }
}

afterAll(async () => {
  await db.delete(businesses).where(like(businesses.slug, `${testPrefix}%`))
  await db.delete(users).where(like(users.email, `${testPrefix}%`))
})

describe("Appointments concurrency and mailer", () => {
  it("allows only 1 confirmed booking when 5 clients book the exact same slot concurrently", async () => {
    mailer.clearOutbox()

    const owner = await registerUser("owner")
    await db
      .update(users)
      .set({ isAdmin: true })
      .where(eq(users.id, owner.user.id))
    const clients = await Promise.all([
      registerUser("c1"),
      registerUser("c2"),
      registerUser("c3"),
      registerUser("c4"),
      registerUser("c5"),
    ])

    const bizRes = await request(app)
      .post("/businesses")
      .set("Cookie", owner.cookie)
      .send({
        name: "Peluquería Concurrencia",
        slug: `${testPrefix}-pelu`,
      })
    expect(bizRes.status).toBe(201)
    const businessId = bizRes.body.business.id as string
    const staffId = bizRes.body.member.id as string
    const slug = bizRes.body.business.slug as string

    const svcRes = await request(app)
      .post(`/businesses/${businessId}/services`)
      .set("Cookie", owner.cookie)
      .send({
        name: "Corte Clásico",
        durationMinutes: 30,
        priceCents: 15000,
      })
    expect(svcRes.status).toBe(201)
    const serviceId = svcRes.body.service.id as string

    // Lunes = 1; buscamos el próximo lunes
    const schedRes = await request(app)
      .post(`/businesses/${businessId}/schedules`)
      .set("Cookie", owner.cookie)
      .send({
        dayOfWeek: 1,
        startTime: "09:00",
        endTime: "12:00",
      })
    expect(schedRes.status).toBe(201)

    const targetDate = "2026-12-14" // Lunes
    const availRes = await request(app).get(
      `/businesses/${slug}/availability?serviceId=${serviceId}&date=${targetDate}`,
    )
    expect(availRes.status).toBe(200)
    expect(availRes.body.slots.length).toBeGreaterThan(0)

    const chosenSlot = availRes.body.slots[0] as {
      staffId: string
      startsAt: string
    }

    const responses = await Promise.all(
      clients.map((c) =>
        request(app).post("/appointments").set("Cookie", c.cookie).send({
          businessId,
          serviceId,
          staffId,
          startsAt: chosenSlot.startsAt,
        }),
      ),
    )

    const statuses = responses.map((r) => r.status)
    const createdCount = statuses.filter((s) => s === 201).length
    const conflictCount = statuses.filter((s) => s === 409).length

    expect(createdCount).toBe(1)
    expect(conflictCount).toBe(4)

    const winner = responses.find((r) => r.status === 201)
    const winnerClientIndex = responses.findIndex((r) => r.status === 201)
    const appointmentId = winner?.body.appointment.id as string

    expect(mailer.getOutbox().length).toBe(1)
    expect(mailer.getOutbox()[0]?.subject).toContain("Turno confirmado")

    // Al cancelar, el slot vuelve a quedar disponible
    const cancelRes = await request(app)
      .patch(`/appointments/${appointmentId}/status`)
      .set("Cookie", clients[winnerClientIndex]?.cookie ?? "")
      .send({ status: "CANCELLED" })
    expect(cancelRes.status).toBe(200)
    expect(cancelRes.body.appointment.status).toBe("CANCELLED")

    expect(mailer.getOutbox().length).toBe(2)
    expect(mailer.getOutbox()[1]?.subject).toContain("Turno cancelado")

    const rebookRes = await request(app)
      .post("/appointments")
      .set("Cookie", clients[0]?.cookie ?? "")
      .send({
        businessId,
        serviceId,
        staffId,
        startsAt: chosenSlot.startsAt,
      })
    expect(rebookRes.status).toBe(201)
  })
})
