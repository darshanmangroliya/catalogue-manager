import mongoose from 'mongoose'

// Readable running numbers (PRD-1001, CAT-2001). $inc is atomic, so two saves at once never get the same number.
const counterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false })

const Counter = mongoose.model('Counter', counterSchema)

export async function nextSequence(name, start) {
  // Seed the counter at `start` the first time without racing a parallel first call.
  await Counter.updateOne({ _id: name }, { $setOnInsert: { seq: start } }, { upsert: true }).catch((err) => {
    if (err?.code !== 11000) throw err
  })
  const doc = await Counter.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { returnDocument: 'after' })
  return doc.seq
}

export default Counter
