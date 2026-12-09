import { z } from "zod"

export const BUSINESS_ROLES = ["OWNER", "STAFF"] as const
export type BusinessRole = (typeof BUSINESS_ROLES)[number]

export const APPOINTMENT_STATUSES = [
  "CONFIRMED",
  "CANCELLED",
  "COMPLETED",
] as const
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]

export const BUSINESS_REQUEST_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
] as const
export type BusinessRequestStatus = (typeof BUSINESS_REQUEST_STATUSES)[number]

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/
const dateRegex = /^\d{4}-\d{2}-\d{2}$/
const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export const UuidParamSchema = z.object({
  id: z.string().uuid("ID inválido"),
})

export const BusinessIdParamSchema = z.object({
  businessId: z.string().uuid("ID de negocio inválido"),
})

export const SlugParamSchema = z.object({
  slug: z.string().trim().min(2).max(60).regex(slugRegex, "Slug inválido"),
})

export const CreateBusinessSchema = z.object({
  name: z.string().trim().min(2, "El nombre es obligatorio").max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "El slug debe tener al menos 3 caracteres")
    .max(60)
    .regex(slugRegex, "Solo minúsculas, números y guiones medios"),
  timezone: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .default("America/Argentina/Buenos_Aires"),
})

export const CreateBusinessRequestSchema = CreateBusinessSchema.extend({
  notes: z
    .string()
    .trim()
    .max(500, "Las notas no pueden superar los 500 caracteres")
    .optional()
    .or(z.literal(""))
    .transform((val) => (val === "" ? undefined : val)),
})

export const AddMemberSchema = z.object({
  email: z.string().trim().email("Email inválido").max(255).toLowerCase(),
  role: z.enum(BUSINESS_ROLES).default("STAFF"),
})

export const CreateServiceSchema = z.object({
  name: z.string().trim().min(2, "El nombre es obligatorio").max(120),
  durationMinutes: z
    .number()
    .int()
    .positive("La duración debe ser mayor a 0")
    .max(480),
  priceCents: z
    .number()
    .int()
    .min(0, "El precio no puede ser negativo")
    .max(100_000_000),
  isActive: z.boolean().optional().default(true),
})

export const UpdateServiceSchema = CreateServiceSchema.partial()

export const CreateScheduleSchema = z
  .object({
    staffId: z.string().uuid().nullable().optional().default(null),
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: z.string().regex(timeRegex, "Formato esperado HH:MM"),
    endTime: z.string().regex(timeRegex, "Formato esperado HH:MM"),
  })
  .refine((data) => data.endTime > data.startTime, {
    message: "La hora de fin debe ser posterior a la de inicio",
    path: ["endTime"],
  })

export const AvailabilityQuerySchema = z.object({
  serviceId: z.string().uuid("serviceId inválido"),
  date: z.string().regex(dateRegex, "Formato esperado YYYY-MM-DD"),
  staffId: z.string().uuid("staffId inválido").optional(),
})

export const CreateAppointmentSchema = z.object({
  businessId: z.string().uuid("businessId inválido"),
  serviceId: z.string().uuid("serviceId inválido"),
  staffId: z.string().uuid("staffId inválido"),
  startsAt: z
    .string()
    .datetime({ offset: true, message: "Fecha/hora inválida" }),
})

export const UpdateAppointmentStatusSchema = z.object({
  status: z.enum(["CANCELLED", "COMPLETED"]),
})

export const ListAppointmentsQuerySchema = z.object({
  businessId: z.string().uuid("businessId inválido").optional(),
})

export type CreateBusinessInput = z.infer<typeof CreateBusinessSchema>
export type CreateBusinessRequestInput = z.infer<
  typeof CreateBusinessRequestSchema
>
export type AddMemberInput = z.infer<typeof AddMemberSchema>
export type CreateServiceInput = z.infer<typeof CreateServiceSchema>
export type UpdateServiceInput = z.infer<typeof UpdateServiceSchema>
export type CreateScheduleInput = z.infer<typeof CreateScheduleSchema>
export type AvailabilityQueryInput = z.infer<typeof AvailabilityQuerySchema>
export type CreateAppointmentInput = z.infer<typeof CreateAppointmentSchema>
export type UpdateAppointmentStatusInput = z.infer<
  typeof UpdateAppointmentStatusSchema
>
