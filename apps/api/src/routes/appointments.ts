import {
  CreateAppointmentSchema,
  ListAppointmentsQuerySchema,
  UpdateAppointmentStatusSchema,
  UuidParamSchema,
} from "@turnos/shared"
import { and, desc, eq, gt, lt } from "drizzle-orm"
import { Router } from "express"
import { db } from "../db.js"
import {
  appointments,
  businessMembers,
  businesses,
  schedules,
  services,
  users,
} from "../db/schema.js"
import { AppError } from "../lib/errors.js"
import { parseSchema } from "../lib/validate.js"
import { requireAuth } from "../middleware/auth.js"
import { appointmentRateLimiter } from "../middleware/rateLimit.js"
import { computeAvailableSlots } from "../services/availability.js"
import { mailer } from "../services/mailer.js"

export const appointmentsRouter = Router()

function formatDateInTimeZone(date: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
  return formatter.format(date)
}

function isPgExclusionViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false
  const record = err as { code?: string; cause?: { code?: string } }
  return record.code === "23P01" || record.cause?.code === "23P01"
}

appointmentsRouter.post(
  "/",
  requireAuth,
  appointmentRateLimiter,
  async (req, res) => {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Autenticación requerida")
    }

    const input = parseSchema(CreateAppointmentSchema, req.body)
    const startsAt = new Date(input.startsAt)
    if (Number.isNaN(startsAt.getTime())) {
      throw new AppError(400, "INVALID_DATE", "Fecha de inicio inválida")
    }

    const clientUser = req.user

    let createdResult: {
      appointment: typeof appointments.$inferSelect
      businessName: string
      serviceName: string
    }

    try {
      createdResult = await db.transaction(async (tx) => {
        // Bloqueo pesimista sobre el profesional para serializar reservas concurrentes
        const [staffMember] = await tx
          .select()
          .from(businessMembers)
          .where(
            and(
              eq(businessMembers.id, input.staffId),
              eq(businessMembers.businessId, input.businessId),
            ),
          )
          .for("update")
          .limit(1)

        if (!staffMember) {
          throw new AppError(
            404,
            "STAFF_NOT_FOUND",
            "Profesional no encontrado en este negocio",
          )
        }

        const [business] = await tx
          .select()
          .from(businesses)
          .where(eq(businesses.id, input.businessId))
          .limit(1)

        if (!business) {
          throw new AppError(404, "BUSINESS_NOT_FOUND", "Negocio no encontrado")
        }

        const [service] = await tx
          .select()
          .from(services)
          .where(
            and(
              eq(services.id, input.serviceId),
              eq(services.businessId, input.businessId),
              eq(services.isActive, true),
            ),
          )
          .limit(1)

        if (!service) {
          throw new AppError(
            404,
            "SERVICE_NOT_FOUND",
            "Servicio no encontrado o inactivo",
          )
        }

        const endsAt = new Date(
          startsAt.getTime() + service.durationMinutes * 60_000,
        )

        const dateStr = formatDateInTimeZone(startsAt, business.timezone)
        const businessSchedules = await tx
          .select()
          .from(schedules)
          .where(eq(schedules.businessId, business.id))

        const matchingSlots = computeAvailableSlots({
          date: dateStr,
          timeZone: business.timezone,
          durationMinutes: service.durationMinutes,
          staffIds: [staffMember.id],
          schedules: businessSchedules,
          booked: [],
        })

        const isWithinSchedule = matchingSlots.some(
          (slot) =>
            new Date(slot.startsAt).getTime() === startsAt.getTime() &&
            new Date(slot.endsAt).getTime() === endsAt.getTime(),
        )

        if (!isWithinSchedule) {
          throw new AppError(
            400,
            "OUTSIDE_SCHEDULE",
            "El horario seleccionado no coincide con un turno disponible del profesional",
          )
        }

        const overlapping = await tx
          .select({ id: appointments.id })
          .from(appointments)
          .where(
            and(
              eq(appointments.staffId, staffMember.id),
              eq(appointments.status, "CONFIRMED"),
              lt(appointments.startsAt, endsAt),
              gt(appointments.endsAt, startsAt),
            ),
          )
          .limit(1)

        if (overlapping.length > 0) {
          throw new AppError(
            409,
            "SLOT_UNAVAILABLE",
            "El horario seleccionado ya fue reservado",
          )
        }

        const [created] = await tx
          .insert(appointments)
          .values({
            businessId: business.id,
            serviceId: service.id,
            staffId: staffMember.id,
            clientId: clientUser.id,
            startsAt,
            endsAt,
            status: "CONFIRMED",
          })
          .returning()

        if (!created) {
          throw new AppError(500, "INTERNAL_ERROR", "No se pudo crear el turno")
        }

        return {
          appointment: created,
          businessName: business.name,
          serviceName: service.name,
        }
      })
    } catch (err) {
      if (isPgExclusionViolation(err)) {
        throw new AppError(
          409,
          "SLOT_UNAVAILABLE",
          "El horario seleccionado ya fue reservado",
        )
      }
      throw err
    }

    await mailer.sendAppointmentConfirmation({
      to: clientUser.email,
      clientName: clientUser.fullName,
      businessName: createdResult.businessName,
      serviceName: createdResult.serviceName,
      startsAt,
    })

    res.status(201).json({ appointment: createdResult.appointment })
  },
)

appointmentsRouter.get("/", requireAuth, async (req, res) => {
  if (!req.user) {
    throw new AppError(401, "UNAUTHORIZED", "Autenticación requerida")
  }

  const query = parseSchema(ListAppointmentsQuerySchema, req.query)

  if (query.businessId) {
    const [member] = await db
      .select()
      .from(businessMembers)
      .where(
        and(
          eq(businessMembers.businessId, query.businessId),
          eq(businessMembers.userId, req.user.id),
        ),
      )
      .limit(1)

    if (!member) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "No tenés permisos para ver los turnos de este negocio",
      )
    }

    const whereClause =
      member.role === "OWNER"
        ? eq(appointments.businessId, query.businessId)
        : and(
            eq(appointments.businessId, query.businessId),
            eq(appointments.staffId, member.id),
          )

    const list = await db
      .select({
        id: appointments.id,
        businessId: appointments.businessId,
        serviceId: appointments.serviceId,
        staffId: appointments.staffId,
        clientId: appointments.clientId,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        status: appointments.status,
        createdAt: appointments.createdAt,
        serviceName: services.name,
        priceCents: services.priceCents,
        durationMinutes: services.durationMinutes,
        clientName: users.fullName,
        clientEmail: users.email,
      })
      .from(appointments)
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(users, eq(appointments.clientId, users.id))
      .where(whereClause)
      .orderBy(desc(appointments.startsAt))

    res.status(200).json({ appointments: list })
    return
  }

  // Vista de cliente: estrictamente sus propios turnos
  const clientAppointments = await db
    .select({
      id: appointments.id,
      businessId: appointments.businessId,
      serviceId: appointments.serviceId,
      staffId: appointments.staffId,
      clientId: appointments.clientId,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      status: appointments.status,
      createdAt: appointments.createdAt,
      businessName: businesses.name,
      businessSlug: businesses.slug,
      serviceName: services.name,
      priceCents: services.priceCents,
      durationMinutes: services.durationMinutes,
    })
    .from(appointments)
    .innerJoin(businesses, eq(appointments.businessId, businesses.id))
    .innerJoin(services, eq(appointments.serviceId, services.id))
    .where(eq(appointments.clientId, req.user.id))
    .orderBy(desc(appointments.startsAt))

  res.status(200).json({ appointments: clientAppointments })
})

appointmentsRouter.patch("/:id/status", requireAuth, async (req, res) => {
  if (!req.user) {
    throw new AppError(401, "UNAUTHORIZED", "Autenticación requerida")
  }

  const { id } = parseSchema(UuidParamSchema, req.params)
  const input = parseSchema(UpdateAppointmentStatusSchema, req.body)

  const [existing] = await db
    .select()
    .from(appointments)
    .where(eq(appointments.id, id))
    .limit(1)

  if (!existing) {
    throw new AppError(404, "APPOINTMENT_NOT_FOUND", "Turno no encontrado")
  }

  const [member] = await db
    .select()
    .from(businessMembers)
    .where(
      and(
        eq(businessMembers.businessId, existing.businessId),
        eq(businessMembers.userId, req.user.id),
      ),
    )
    .limit(1)

  const isClientOwner = existing.clientId === req.user.id
  const isBusinessOwner = member?.role === "OWNER"
  const isAssignedStaff =
    member?.role === "STAFF" && existing.staffId === member.id

  if (input.status === "COMPLETED") {
    if (!isBusinessOwner && !isAssignedStaff) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Solo el negocio puede marcar un turno como completado",
      )
    }
  } else if (input.status === "CANCELLED") {
    if (!isClientOwner && !isBusinessOwner && !isAssignedStaff) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "No tenés permisos para cancelar este turno",
      )
    }
  }

  if (existing.status === input.status) {
    res.status(200).json({ appointment: existing })
    return
  }

  const [updated] = await db
    .update(appointments)
    .set({ status: input.status })
    .where(eq(appointments.id, existing.id))
    .returning()

  if (input.status === "CANCELLED") {
    const [client] = await db
      .select({ email: users.email, fullName: users.fullName })
      .from(users)
      .where(eq(users.id, existing.clientId))
      .limit(1)

    const [business] = await db
      .select({ name: businesses.name })
      .from(businesses)
      .where(eq(businesses.id, existing.businessId))
      .limit(1)

    const [service] = await db
      .select({ name: services.name })
      .from(services)
      .where(eq(services.id, existing.serviceId))
      .limit(1)

    if (client && business && service) {
      await mailer.sendAppointmentCancellation({
        to: client.email,
        clientName: client.fullName,
        businessName: business.name,
        serviceName: service.name,
        startsAt: existing.startsAt,
      })
    }
  }

  res.status(200).json({ appointment: updated })
})
