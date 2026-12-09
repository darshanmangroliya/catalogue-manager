import env, { envFileFound, envFilePath } from './config/env.js'
import { isLocalUri, redactUri } from './config/mongoUri.js'
import { connectDB, disconnectDB } from './config/db.js'
import { createApp } from './app.js'

async function main() {
  console.log(`Settings: ${envFileFound ? envFilePath : `${envFilePath} (NOT FOUND, using defaults)`}`)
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
  await PlatformTemplate.applyFlipkartSizeDefaults()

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
