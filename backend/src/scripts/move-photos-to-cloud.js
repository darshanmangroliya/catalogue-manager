// Copies the photos saved by the older Create Catalogue form from the uploads folder on this computer to your
// Cloudinary account, so the online (hosted) copy of the app can show them. Files on this computer are kept.
// Usage (from the project root):  npm run photos:move-to-cloud
import env, { paths } from '../config/env.js'
import { isLocalUri } from '../config/mongoUri.js'
import { connectDB, disconnectDB } from '../config/db.js'
import { getCloudinaryConfig } from '../services/imageHosting.service.js'
import { movePhotosToCloud } from '../services/photoMove.service.js'

try {
  await connectDB(env.MONGODB_URI)
  if (isLocalUri(env.MONGODB_URI)) {
    console.log('Note: this computer uses the local database, not Atlas. The hosted app will not see these photos')
    console.log('until the data is in Atlas (run  npm run setup:shared  and  npm run db:copy-to-atlas  first).\n')
  }
  if (!(await getCloudinaryConfig())) {
    throw new Error('Cloudinary is not set up. Open the app, go to Settings → Photo hosting, add your keys, then run this again.')
  }
  console.log(`Copying photos from ${paths.uploads} to Cloudinary…`)
  const r = await movePhotosToCloud({ log: (line) => console.log(line) })
  console.log(`\nDone. Copied ${r.moved} photo(s). ${r.skipped} were already on Cloudinary.`)
  if (r.missing.length) {
    console.log(`${r.missing.length} photo file(s) were not found in the uploads folder (they stay as they were):`)
    for (const f of r.missing.slice(0, 20)) console.log(`  - ${f}`)
    console.log('If your photos are in another folder (for example on another PC), run this command on that PC.')
  }
  if (r.failed.length) {
    console.log(`${r.failed.length} photo(s) could not be copied. Run the command again to retry them:`)
    for (const f of r.failed.slice(0, 20)) console.log(`  - ${f.fileName}: ${f.message}`)
    process.exitCode = 1
  }
} catch (err) {
  console.error(`\nPhotos were not copied: ${err.message}`)
  process.exitCode = 1
} finally {
  await disconnectDB().catch(() => {})
}
