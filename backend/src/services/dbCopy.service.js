// Copies every collection (documents and indexes) from one MongoDB database to another.
// Used by `npm run db:copy-to-atlas` to move the data from a local MongoDB into MongoDB Atlas.
// It never deletes anything: it refuses to run when the target already holds documents.

const BATCH = 500

/** Collections worth copying: everything except MongoDB's own system.* collections and views. */
async function userCollections(db) {
  const list = await db.listCollections({}, { nameOnly: false }).toArray()
  return list.filter((c) => c.type !== 'view' && !c.name.startsWith('system.')).map((c) => c.name).sort()
}

/** Document counts per collection, for the summary shown before copying. */
export async function describeDatabase(db) {
  const names = await userCollections(db)
  const counts = {}
  for (const name of names) counts[name] = await db.collection(name).countDocuments()
  const stats = await db.stats().catch(() => ({}))
  return { counts, dataSize: stats.dataSize || 0, storageSize: stats.storageSize || 0 }
}

/** Throws when the target database already holds documents, so nothing gets mixed or overwritten. */
export async function assertTargetEmpty(db) {
  const { counts } = await describeDatabase(db)
  const nonEmpty = Object.entries(counts).filter(([, n]) => n > 0)
  if (nonEmpty.length) {
    const list = nonEmpty.map(([name, n]) => `${name} (${n})`).join(', ')
    const err = new Error(`The target database already has data: ${list}. Nothing was copied.`)
    err.code = 'TARGET_NOT_EMPTY'
    throw err
  }
}

/**
 * Copies all documents (keeping their _id) and all indexes from `source` to `target` (both mongodb Db objects).
 * Returns { collectionName: copiedCount }.
 */
export async function copyDatabase(source, target, { onProgress = () => {} } = {}) {
  await assertTargetEmpty(target)
  const copied = {}
  for (const name of await userCollections(source)) {
    const from = source.collection(name)
    const to = target.collection(name)
    let n = 0
    let batch = []
    for await (const doc of from.find({}).sort({ _id: 1 })) {
      batch.push(doc)
      if (batch.length >= BATCH) {
        await to.insertMany(batch, { ordered: true })
        n += batch.length
        batch = []
        onProgress(name, n)
      }
    }
    if (batch.length) {
      await to.insertMany(batch, { ordered: true })
      n += batch.length
    }
    if (!n) await target.createCollection(name).catch(() => {}) // keep empty collections too

    // Indexes after the data: faster, and the source data already satisfies any unique index.
    for (const spec of await from.indexes()) {
      if (spec.name === '_id_') continue
      const { key, v: _v, ns: _ns, ...options } = spec
      await to.createIndex(key, options)
    }
    copied[name] = n
    onProgress(name, n, true)
  }
  return copied
}
