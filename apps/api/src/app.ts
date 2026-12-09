import cookieParser from "cookie-parser"
import cors from "cors"
import express from "express"
import helmet from "helmet"
import { checkDatabaseConnection } from "./db.js"
import { errorHandler } from "./lib/errors.js"
import { appointmentsRouter } from "./routes/appointments.js"
import { authRouter } from "./routes/auth.js"
import { businessRequestsRouter } from "./routes/businessRequests.js"
import { businessesRouter } from "./routes/businesses.js"

export function createApp() {
  const app = express()

  app.use(helmet())

  const allowedOrigin = process.env.FRONTEND_URL
  app.use(
    cors({
      origin: allowedOrigin ? [allowedOrigin] : false,
      credentials: true,
    }),
  )

  app.use(express.json({ limit: "100kb" }))
  app.use(cookieParser())

  app.get("/health", async (_req, res) => {
    try {
      const dbOk = await checkDatabaseConnection()
      if (!dbOk) {
        res.status(503).json({ status: "error", db: "unreachable" })
        return
      }
      res.status(200).json({ status: "ok", db: "connected" })
    } catch {
      res.status(503).json({ status: "error", db: "unreachable" })
    }
  })

  app.use("/auth", authRouter)
  app.use("/businesses", businessesRouter)
  app.use("/appointments", appointmentsRouter)
  app.use("/", businessRequestsRouter)

  app.use(errorHandler)

  return app
}
