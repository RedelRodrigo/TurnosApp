import type { BusinessRole } from "@turnos/shared"
import { BusinessIdParamSchema } from "@turnos/shared"
import { and, eq } from "drizzle-orm"
import type { NextFunction, Request, Response } from "express"
import { db } from "../db.js"
import { businessMembers } from "../db/schema.js"
import { AppError } from "../lib/errors.js"
import { parseSchema } from "../lib/validate.js"

export interface BusinessMembership {
  id: string
  businessId: string
  userId: string
  role: BusinessRole
}

declare global {
  namespace Express {
    interface Request {
      businessMember?: BusinessMembership
    }
  }
}

export function requireBusinessRole(...allowedRoles: BusinessRole[]) {
  return async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> => {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Autenticación requerida")
    }

    const { businessId } = parseSchema(BusinessIdParamSchema, req.params)

    const [member] = await db
      .select()
      .from(businessMembers)
      .where(
        and(
          eq(businessMembers.businessId, businessId),
          eq(businessMembers.userId, req.user.id),
        ),
      )
      .limit(1)

    if (!member) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "No tenés permisos sobre este negocio",
      )
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(member.role)) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Tu rol no tiene permisos para realizar esta acción",
      )
    }

    req.businessMember = {
      id: member.id,
      businessId: member.businessId,
      userId: member.userId,
      role: member.role,
    }

    next()
  }
}

export function requireAdmin(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    throw new AppError(401, "UNAUTHORIZED", "Autenticación requerida")
  }
  if (!req.user.isAdmin) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Solo un administrador puede realizar esta acción",
    )
  }
  next()
}
