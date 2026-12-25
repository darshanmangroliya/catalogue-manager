import mongoose from 'mongoose'

// How many AI requests were sent per provider and day, so the page can show it. The day is Pacific time, because
// that is when Gemini's free count starts again. Old days are removed by MongoDB after about two months.
const aiUsageSchema = new mongoose.Schema(
  {
    _id: { type: String }, // "gemini:2026-12-25"
    count: { type: Number, default: 0 },
  },
  { timestamps: true },
)
aiUsageSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 24 * 3600 })

const dayId = (provider) => `${provider}:${new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date())}`

aiUsageSchema.statics.add = async function add(provider) {
  // Counting must never stop a request (two first requests of a day at the same moment can clash).
  await this.updateOne({ _id: dayId(provider) }, { $inc: { count: 1 } }, { upsert: true }).catch(() => {})
}
aiUsageSchema.statics.today = async function today(provider) {
  return (await this.findById(dayId(provider)).lean())?.count || 0
}

export default mongoose.model('AiUsage', aiUsageSchema)
