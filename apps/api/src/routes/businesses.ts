import {
  AddMemberSchema,
  AvailabilityQuerySchema,
  BusinessIdParamSchema,
  CreateBusinessSchema,
  CreateScheduleSchema,
  CreateServiceSchema,
  SlugParamSchema,
  UpdateServiceSchema,
  UuidParamSchema,
} from "@turnos/shared"
import { and, eq, gt, lt } from "drizzle-orm"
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
import { requireAdmin, requireBusinessRole } from "../middleware/roles.js"
import {
  computeAvailableSlots,
  zonedDateTimeToUtc,
} from "../services/availability.js"

export const businessesRouter = Router()

// --- Rutas Públicas ---

businessesRouter.get("/:slug/public", async (req, res) => {
  const { slug } = parseSchema(SlugParamSchema, req.params)

  const [business] = await db
    .select({
      id: businesses.id,
      name: businesses.name,
      slug: businesses.slug,
      timezone: businesses.timezone,
    })
    .from(businesses)
    .where(eq(businesses.slug, slug))
    .limit(1)

  if (!business) {
    throw new AppError(404, "BUSINESS_NOT_FOUND", "Negocio no encontrado")
  }

  const activeServices = await db
    .select()
    .from(services)
    .where(
      and(eq(services.businessId, business.id), eq(services.isActive, true)),
    )

  const staff = await db
    .select({
      id: businessMembers.id,
      role: businessMembers.role,
      fullName: users.fullName,
    })
    .from(businessMembers)
    .innerJoin(users, eq(businessMembers.userId, users.id))
    .where(eq(businessMembers.businessId, business.id))

  res.status(200).json({ business, services: activeServices, staff })
})

businessesRouter.get("/:slug/availability", async (req, res) => {
  const { slug } = parseSchema(SlugParamSchema, req.params)
  const query = parseSchema(AvailabilityQuerySchema, req.query)

  const [business] = await db
    .select()
    .from(businesses)
    .where(eq(businesses.slug, slug))
    .limit(1)

  if (!business) {
    throw new AppError(404, "BUSINESS_NOT_FOUND", "Negocio no encontrado")
  }

  const [service] = await db
    .select()
    .from(services)
    .where(
      and(
        eq(services.id, query.serviceId),
        eq(services.businessId, business.id),
        eq(services.isActive, true),
      ),
    )
    .limit(1)

  if (!service) {
    throw new AppError(404, "SERVICE_NOT_FOUND", "Servicio no encontrado")
  }

  const members = await db
    .select({ id: businessMembers.id })
    .from(businessMembers)
    .where(eq(businessMembers.businessId, business.id))

  const staffIds = query.staffId
    ? members.filter((m) => m.id === query.staffId).map((m) => m.id)
    : members.map((m) => m.id)

  if (staffIds.length === 0) {
    res.status(200).json({ slots: [] })
    return
  }

  const businessSchedules = await db
    .select()
    .from(schedules)
    .where(eq(schedules.businessId, business.id))

  const dayStart = zonedDateTimeToUtc(query.date, "00:00", business.timezone)
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000)

  const booked = await db
    .select({
      staffId: appointments.staffId,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
    })
    .from(appointments)
    .where(
      and(
        eq(appointments.businessId, business.id),
        eq(appointments.status, "CONFIRMED"),
        lt(appointments.startsAt, dayEnd),
        gt(appointments.endsAt, dayStart),
      ),
    )

  const slots = computeAvailableSlots({
    date: query.date,
    timeZone: business.timezone,
    durationMinutes: service.durationMinutes,
    staffIds,
    schedules: businessSchedules,
    booked,
  })

  res.status(200).json({ slots })
})

// --- Rutas Privadas ---

businessesRouter.get("/", requireAuth, async (req, res) => {
  if (!req.user) {
    throw new AppError(401, "UNAUTHORIZED", "Autenticación requerida")
  }

  const rows = await db
    .select({
      id: businesses.id,
      name: businesses.name,
      slug: businesses.slug,
      timezone: businesses.timezone,
      createdAt: businesses.createdAt,
      role: businessMembers.role,
      memberId: businessMembers.id,
    })
    .from(businessMembers)
    .innerJoin(businesses, eq(businessMembers.businessId, businesses.id))
    .where(eq(businessMembers.userId, req.user.id))

  res.status(200).json({ businesses: rows })
})

businessesRouter.post("/", requireAuth, requireAdmin, async (req, res) => {
  if (!req.user) {
    throw new AppError(401, "UNAUTHORIZED", "Autenticación requerida")
  }

  const input = parseSchema(CreateBusinessSchema, req.body)

  const existing = await db
    .select({ id: businesses.id })
    .from(businesses)
    .where(eq(businesses.slug, input.slug))
    .limit(1)

  if (existing.length > 0) {
    throw new AppError(
      409,
      "SLUG_EXISTS",
      "Ya existe un negocio con ese identificador (slug)",
    )
  }

  const userId = req.user.id
  const result = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(businesses)
      .values({
        ownerId: userId,
        name: input.name,
        slug: input.slug,
        timezone: input.timezone,
      })
      .returning()

    if (!created) {
      throw new AppError(500, "INTERNAL_ERROR", "No se pudo crear el negocio")
    }

    const [member] = await tx
      .insert(businessMembers)
      .values({
        businessId: created.id,
        userId,
        role: "OWNER",
      })
      .returning()

    return { business: created, member }
  })

  res.status(201).json(result)
})

// --- Miembros ---

businessesRouter.get(
  "/:businessId/members",
  requireAuth,
  requireBusinessRole("OWNER", "STAFF"),
  async (req, res) => {
    const { businessId } = parseSchema(BusinessIdParamSchema, req.params)

    const members = await db
      .select({
        id: businessMembers.id,
        userId: businessMembers.userId,
        role: businessMembers.role,
        fullName: users.fullName,
        email: users.email,
      })
      .from(businessMembers)
      .innerJoin(users, eq(businessMembers.userId, users.id))
      .where(eq(businessMembers.businessId, businessId))

    res.status(200).json({ members })
  },
)

businessesRouter.post(
  "/:businessId/members",
  requireAuth,
  requireBusinessRole("OWNER"),
  async (req, res) => {
    const { businessId } = parseSchema(BusinessIdParamSchema, req.params)
    const input = parseSchema(AddMemberSchema, req.body)

    const [targetUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1)

    if (!targetUser) {
      throw new AppError(
        404,
        "USER_NOT_FOUND",
        "No existe un usuario registrado con ese email",
      )
    }

    const existing = await db
      .select({ id: businessMembers.id })
      .from(businessMembers)
      .where(
        and(
          eq(businessMembers.businessId, businessId),
          eq(businessMembers.userId, targetUser.id),
        ),
      )
      .limit(1)

    if (existing.length > 0) {
      throw new AppError(
        409,
        "MEMBER_EXISTS",
        "El usuario ya pertenece a este negocio",
      )
    }

    const [member] = await db
      .insert(businessMembers)
      .values({
        businessId,
        userId: targetUser.id,
        role: input.role,
      })
      .returning()

    res.status(201).json({
      member: {
        ...member,
        fullName: targetUser.fullName,
        email: targetUser.email,
      },
    })
  },
)

// --- Servicios ---

businessesRouter.get(
  "/:businessId/services",
  requireAuth,
  requireBusinessRole("OWNER", "STAFF"),
  async (req, res) => {
    const { businessId } = parseSchema(BusinessIdParamSchema, req.params)

    const list = await db
      .select()
      .from(services)
      .where(eq(services.businessId, businessId))

    res.status(200).json({ services: list })
  },
)

businessesRouter.post(
  "/:businessId/services",
  requireAuth,
  requireBusinessRole("OWNER"),
  async (req, res) => {
    const { businessId } = parseSchema(BusinessIdParamSchema, req.params)
    const input = parseSchema(CreateServiceSchema, req.body)

    const [service] = await db
      .insert(services)
      .values({
        businessId,
        name: input.name,
        durationMinutes: input.durationMinutes,
        priceCents: input.priceCents,
        isActive: input.isActive,
      })
      .returning()

    res.status(201).json({ service })
  },
)

businessesRouter.patch(
  "/:businessId/services/:id",
  requireAuth,
  requireBusinessRole("OWNER"),
  async (req, res) => {
    const { businessId } = parseSchema(BusinessIdParamSchema, req.params)
    const { id } = parseSchema(UuidParamSchema, req.params)
    const input = parseSchema(UpdateServiceSchema, req.body)

    const [updated] = await db
      .update(services)
      .set(input)
      .where(and(eq(services.id, id), eq(services.businessId, businessId)))
      .returning()

    if (!updated) {
      throw new AppError(404, "SERVICE_NOT_FOUND", "Servicio no encontrado")
    }

    res.status(200).json({ service: updated })
  },
)

businessesRouter.delete(
  "/:businessId/services/:id",
  requireAuth,
  requireBusinessRole("OWNER"),
  async (req, res) => {
    const { businessId } = parseSchema(BusinessIdParamSchema, req.params)
    const { id } = parseSchema(UuidParamSchema, req.params)

    const [updated] = await db
      .update(services)
      .set({ isActive: false })
      .where(and(eq(services.id, id), eq(services.businessId, businessId)))
      .returning()

    if (!updated) {
      throw new AppError(404, "SERVICE_NOT_FOUND", "Servicio no encontrado")
    }

    res.status(200).json({ service: updated })
  },
)

// --- Horarios (Schedules) ---

businessesRouter.get(
  "/:businessId/schedules",
  requireAuth,
  requireBusinessRole("OWNER", "STAFF"),
  async (req, res) => {
    const { businessId } = parseSchema(BusinessIdParamSchema, req.params)

    const list = await db
      .select()
      .from(schedules)
      .where(eq(schedules.businessId, businessId))

    res.status(200).json({ schedules: list })
  },
)

businessesRouter.post(
  "/:businessId/schedules",
  requireAuth,
  requireBusinessRole("OWNER", "STAFF"),
  async (req, res) => {
    const { businessId } = parseSchema(BusinessIdParamSchema, req.params)
    const input = parseSchema(CreateScheduleSchema, req.body)

    if (
      req.businessMember?.role === "STAFF" &&
      input.staffId !== req.businessMember.id
    ) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Solo podés configurar tus propios horarios",
      )
    }

    if (input.staffId) {
      const [staff] = await db
        .select({ id: businessMembers.id })
        .from(businessMembers)
        .where(
          and(
            eq(businessMembers.id, input.staffId),
            eq(businessMembers.businessId, businessId),
          ),
        )
        .limit(1)

      if (!staff) {
        throw new AppError(
          404,
          "STAFF_NOT_FOUND",
          "El profesional no pertenece a este negocio",
        )
      }
    }

    const [schedule] = await db
      .insert(schedules)
      .values({
        businessId,
        staffId: input.staffId,
        dayOfWeek: input.dayOfWeek,
        startTime: input.startTime,
        endTime: input.endTime,
      })
      .returning()

    res.status(201).json({ schedule })
  },
)

businessesRouter.delete(
  "/:businessId/schedules/:id",
  requireAuth,
  requireBusinessRole("OWNER", "STAFF"),
  async (req, res) => {
    const { businessId } = parseSchema(BusinessIdParamSchema, req.params)
    const { id } = parseSchema(UuidParamSchema, req.params)

    const [existing] = await db
      .select()
      .from(schedules)
      .where(and(eq(schedules.id, id), eq(schedules.businessId, businessId)))
      .limit(1)

    if (!existing) {
      throw new AppError(404, "SCHEDULE_NOT_FOUND", "Horario no encontrado")
    }

    if (
      req.businessMember?.role === "STAFF" &&
      existing.staffId !== req.businessMember.id
    ) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Solo podés eliminar tus propios horarios",
      )
    }

    await db.delete(schedules).where(eq(schedules.id, existing.id))
    res.status(204).send()
  },
)
