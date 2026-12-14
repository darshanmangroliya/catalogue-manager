import env, { envFileFound, envFilePath } from './config/env.js'
import { isLocalUri, redactUri } from './config/mongoUri.js'
import { connectDB, disconnectDB } from './config/db.js'
import { createApp } from './app.js'

async function main() {
  // Online hosts (Render) have no backend/.env; their settings come from the host's environment variables.
  const fromHost = !envFileFound && process.env.MONGODB_URI
  console.log(`Settings: ${envFileFound ? envFilePath : fromHost ? "the host's environment variables" : `${envFilePath} (NOT FOUND, using defaults)`}`)
  console.log(`Database: ${isLocalUri(env.MONGODB_URI) ? 'local MongoDB' : 'cloud (Atlas)'} ${redactUri(env.MONGODB_URI)}`)
  try {
    await connectDB(env.MONGODB_URI)
  } catch {
    process.exit(1)
  }

  // Accounts made by older versions were labelled "Flipkart Account 1"; show their store names instead.
  const { default: SellerAccount } = await import('./models/SellerAccount.js')
  await SellerAccount.useStoreNamesAsLabels()
  const { default: PlatformTemplate } = await import('./models/PlatformTemplate.js')
  await import('./models/Counter.js')
  await import('./models/SareeCategory.js')
  await PlatformTemplate.applyHiddenDefaults()
  await PlatformTemplate.applyRowFormulaDefaults()
  await PlatformTemplate.applyOnceDefaults()
  await PlatformTemplate.applyDescriptionDefaults()
  await PlatformTemplate.applyFabricDefaults()
  // Sarees saved on New Catalogue by older versions become Products too.
  const { linkEarlierCatalogues } = await import('./services/productLink.service.js')
  await linkEarlierCatalogues().catch((err) => console.error('Could not add earlier New Catalogue sarees to Products:', err.message))

  const app = createApp()
  // `npm start` on your PC passes --port 3006, so the whole app opens where `npm run dev` shows it.
  // Render (and `npm run dev`) don't pass it and use PORT (Render sets its own).
  const port = portArg(process.argv) || env.PORT
  const server = app.listen(port, () => {
    const where = process.env.RENDER_EXTERNAL_URL || `http://localhost:${port}`
    console.log(portArg(process.argv) ? `Catalogue Manager is running: open ${where}` : `API running at ${where}/api (${env.NODE_ENV})`)
  })
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') console.error(`Port ${port} is already in use. Is the app (or npm run dev) already running in another window? Close it with Ctrl+C and try again.`)
    else console.error(err)
    process.exit(1)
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

// "--port 3006" (or "--port=3006") on the command line, as a number; null if not given.
function portArg(argv) {
  const i = argv.findIndex((a) => a === '--port' || a.startsWith('--port='))
  if (i < 0) return null
  const n = Number(argv[i].includes('=') ? argv[i].split('=')[1] : argv[i + 1])
  return Number.isInteger(n) && n > 0 ? n : null
}
