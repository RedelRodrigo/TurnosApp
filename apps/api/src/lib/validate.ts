import { AppError } from "./errors.js"

interface ZodLikeSchema<Output> {
  safeParse(
    data: unknown,
  ):
    | { success: true; data: Output }
    | { success: false; error: { flatten(): { fieldErrors: unknown } } }
}

export function parseSchema<Output>(
  schema: ZodLikeSchema<Output>,
  data: unknown,
): Output {
  const result = schema.safeParse(data)
  if (!result.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Datos de entrada inválidos",
      result.error.flatten().fieldErrors,
    )
  }
  return result.data
}
