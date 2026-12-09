import rateLimit from "express-rate-limit"

const isTestEnv = () => process.env.NODE_ENV === "test"

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => isTestEnv() && process.env.ENABLE_RATE_LIMIT_IN_TEST !== "true",
  message: {
    error: {
      code: "RATE_LIMITED",
      message: "Demasiados intentos. Por favor, esperá unos minutos.",
    },
  },
})

export const appointmentRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => isTestEnv() && process.env.ENABLE_RATE_LIMIT_IN_TEST !== "true",
  message: {
    error: {
      code: "RATE_LIMITED",
      message:
        "Demasiadas solicitudes de reserva. Intentá nuevamente más tarde.",
    },
  },
})
