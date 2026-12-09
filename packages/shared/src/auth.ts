import { z } from "zod"

export const ROLES = ["OWNER", "STAFF", "CLIENT"] as const
export type UserRole = (typeof ROLES)[number]

export const RegisterSchema = z.object({
  email: z.string().trim().email("Email inválido").max(255).toLowerCase(),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    .max(128, "La contraseña no puede superar los 128 caracteres"),
  fullName: z
    .string()
    .trim()
    .min(2, "El nombre completo es obligatorio")
    .max(150),
  phone: z
    .string()
    .trim()
    .max(50)
    .optional()
    .or(z.literal(""))
    .transform((val) => (val === "" ? undefined : val)),
})

export const LoginSchema = z.object({
  email: z.string().trim().email("Email inválido").max(255).toLowerCase(),
  password: z.string().min(1, "La contraseña es obligatoria").max(128),
})

export const UserResponseSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  fullName: z.string(),
  phone: z.string().nullable(),
  isAdmin: z.boolean(),
  createdAt: z.string().datetime(),
})

export type RegisterInput = z.infer<typeof RegisterSchema>
export type LoginInput = z.infer<typeof LoginSchema>
export type UserResponse = z.infer<typeof UserResponseSchema>
