import mongoose from 'mongoose'

mongoose.set('strictQuery', true)

export async function connectDB(uri) {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 })
    const { host, port, name } = mongoose.connection
    console.log(`MongoDB connected: ${host}:${port}/${name}`)
  } catch (err) {
    console.error(`\nCould not connect to MongoDB at ${uri}`)
    console.error('Check that the "MongoDB Server" Windows service is running (services.msc), then try again.')
    console.error(`Details: ${err.message}\n`)
    throw err
  }
}

export async function disconnectDB() {
  await mongoose.disconnect()
}
