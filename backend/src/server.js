import env from './config/env.js'
import { connectDB, disconnectDB } from './config/db.js'
import { createApp } from './app.js'

async function main() {
  try {
    await connectDB(env.MONGODB_URI)
  } catch {
    process.exit(1)
  }

  const app = createApp()
  const server = app.listen(env.PORT, () => {
    console.log(`API running at http://localhost:${env.PORT}/api (${env.NODE_ENV})`)
  })

  const shutdown = async () => {
    server.close()
    await disconnectDB()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main()
