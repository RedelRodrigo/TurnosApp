import cors from "cors"
import express from "express"
import helmet from "helmet"
import { checkDatabaseConnection } from "./db.js"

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

  return app
}
