import { CreateBusinessRequestSchema, UuidParamSchema } from "@turnos/shared"
import { and, desc, eq } from "drizzle-orm"
import { Router } from "express"
import { db } from "../db.js"
import {
  businessMembers,
  businessRequests,
  businesses,
  users,
} from "../db/schema.js"
import { AppError } from "../lib/errors.js"
import { parseSchema } from "../lib/validate.js"
import { requireAuth } from "../middleware/auth.js"
import { requireAdmin } from "../middleware/roles.js"

export const businessRequestsRouter = Router()

businessRequestsRouter.post(
  "/business-requests",
  requireAuth,
  async (req, res) => {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Autenticación requerida")
    }

    const input = parseSchema(CreateBusinessRequestSchema, req.body)

    const existingBusiness = await db
      .select({ id: businesses.id })
      .from(businesses)
      .where(eq(businesses.slug, input.slug))
      .limit(1)

    if (existingBusiness.length > 0) {
      throw new AppError(
        409,
        "SLUG_EXISTS",
        "Ya existe un negocio con ese identificador (slug)",
      )
    }

    const existingPending = await db
      .select({ id: businessRequests.id })
      .from(businessRequests)
      .where(
        and(
          eq(businessRequests.slug, input.slug),
          eq(businessRequests.status, "PENDING"),
        ),
      )
      .limit(1)

    if (existingPending.length > 0) {
      throw new AppError(
        409,
        "SLUG_PENDING",
        "Ya existe una solicitud pendiente con ese slug",
      )
    }

    const [created] = await db
      .insert(businessRequests)
      .values({
        requesterId: req.user.id,
        name: input.name,
        slug: input.slug,
        timezone: input.timezone,
        notes: input.notes ?? null,
        status: "PENDING",
      })
      .returning()

    res.status(201).json({ request: created })
  },
)

businessRequestsRouter.get(
  "/business-requests/mine",
  requireAuth,
  async (req, res) => {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Autenticación requerida")
    }

    const list = await db
      .select()
      .from(businessRequests)
      .where(eq(businessRequests.requesterId, req.user.id))
      .orderBy(desc(businessRequests.createdAt))

    res.status(200).json({ requests: list })
  },
)

businessRequestsRouter.get(
  "/admin/business-requests",
  requireAuth,
  requireAdmin,
  async (_req, res) => {
    const list = await db
      .select({
        id: businessRequests.id,
        requesterId: businessRequests.requesterId,
        name: businessRequests.name,
        slug: businessRequests.slug,
        timezone: businessRequests.timezone,
        notes: businessRequests.notes,
        status: businessRequests.status,
        reviewedAt: businessRequests.reviewedAt,
        createdAt: businessRequests.createdAt,
        requesterName: users.fullName,
        requesterEmail: users.email,
      })
      .from(businessRequests)
      .innerJoin(users, eq(businessRequests.requesterId, users.id))
      .orderBy(desc(businessRequests.createdAt))

    res.status(200).json({ requests: list })
  },
)

businessRequestsRouter.post(
  "/admin/business-requests/:id/approve",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Autenticación requerida")
    }

    const { id } = parseSchema(UuidParamSchema, req.params)
    const reviewerId = req.user.id

    const result = await db.transaction(async (tx) => {
      const [requestRow] = await tx
        .select()
        .from(businessRequests)
        .where(eq(businessRequests.id, id))
        .for("update")
        .limit(1)

      if (!requestRow) {
        throw new AppError(404, "REQUEST_NOT_FOUND", "Solicitud no encontrada")
      }

      if (requestRow.status !== "PENDING") {
        throw new AppError(
          409,
          "ALREADY_REVIEWED",
          "La solicitud ya fue revisada",
        )
      }

      const existingBiz = await tx
        .select({ id: businesses.id })
        .from(businesses)
        .where(eq(businesses.slug, requestRow.slug))
        .limit(1)

      if (existingBiz.length > 0) {
        throw new AppError(
          409,
          "SLUG_EXISTS",
          "El slug ya fue utilizado por otro negocio",
        )
      }

      const [createdBiz] = await tx
        .insert(businesses)
        .values({
          ownerId: requestRow.requesterId,
          name: requestRow.name,
          slug: requestRow.slug,
          timezone: requestRow.timezone,
        })
        .returning()

      if (!createdBiz) {
        throw new AppError(500, "INTERNAL_ERROR", "No se pudo crear el negocio")
      }

      await tx.insert(businessMembers).values({
        businessId: createdBiz.id,
        userId: requestRow.requesterId,
        role: "OWNER",
      })

      const [updatedReq] = await tx
        .update(businessRequests)
        .set({
          status: "APPROVED",
          reviewedBy: reviewerId,
          reviewedAt: new Date(),
        })
        .where(eq(businessRequests.id, requestRow.id))
        .returning()

      return { request: updatedReq, business: createdBiz }
    })

    res.status(200).json(result)
  },
)

businessRequestsRouter.post(
  "/admin/business-requests/:id/reject",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Autenticación requerida")
    }

    const { id } = parseSchema(UuidParamSchema, req.params)

    const [requestRow] = await db
      .select()
      .from(businessRequests)
      .where(eq(businessRequests.id, id))
      .limit(1)

    if (!requestRow) {
      throw new AppError(404, "REQUEST_NOT_FOUND", "Solicitud no encontrada")
    }

    if (requestRow.status !== "PENDING") {
      throw new AppError(
        409,
        "ALREADY_REVIEWED",
        "La solicitud ya fue revisada",
      )
    }

    const [updated] = await db
      .update(businessRequests)
      .set({
        status: "REJECTED",
        reviewedBy: req.user.id,
        reviewedAt: new Date(),
      })
      .where(eq(businessRequests.id, requestRow.id))
      .returning()

    res.status(200).json({ request: updated })
  },
)
