// Local "forgot password": sets a new password for the owner account from the terminal.
// Usage (from project root):  npm run reset-password
import readline from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import env from '../config/env.js'
import { connectDB, disconnectDB } from '../config/db.js'
import User from '../models/User.js'

const rl = readline.createInterface({ input, output })

try {
  await connectDB(env.MONGODB_URI)
  const users = await User.find().sort({ createdAt: 1 })
  if (!users.length) {
    console.log('No account exists yet. Open the app in the browser to create the owner account.')
  } else {
    let user = users[0]
    if (users.length > 1) {
      users.forEach((u, i) => console.log(`${i + 1}. ${u.email}`))
      const n = Number(await rl.question('Which account? Enter the number: '))
      user = users[n - 1]
      if (!user) throw new Error('No account with that number.')
    } else {
      console.log(`Resetting the password for ${user.email}`)
    }
    const pw = await rl.question('New password (at least 8 characters): ')
    if (pw.length < 8 || pw.length > 72) throw new Error('Password must be 8 to 72 characters.')
    const again = await rl.question('Type it again: ')
    if (pw !== again) throw new Error('The two passwords do not match.')
    await user.setPassword(pw)
    user.tokenVersion += 1 // signs out every open browser session
    await user.save()
    console.log('Password updated. Sign in with the new password.')
  }
} catch (err) {
  console.error(`Password was not changed: ${err.message}`)
  process.exitCode = 1
} finally {
  rl.close()
  await disconnectDB().catch(() => {})
}
