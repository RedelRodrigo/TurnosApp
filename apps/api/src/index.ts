import { createApp } from "./app.js"
import { pool } from "./db.js"

const port = Number(process.env.PORT ?? 3001)
const app = createApp()

const server = app.listen(port, () => {
  console.log(`API running on http://localhost:${port}`)
})

async function shutdown(signal: string) {
  console.log(`Received ${signal}, closing server...`)
  server.close(async () => {
    await pool.end()
    process.exit(0)
  })
}

process.on("SIGINT", () => shutdown("SIGINT"))
process.on("SIGTERM", () => shutdown("SIGTERM"))
