// Guards against a page asking the shared app context for something it no longer provides
// (that is what crashed the Seller Accounts page: it still read `catalogues` after the sample data was removed).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src')

function provided() {
  const ctx = fs.readFileSync(path.join(src, 'context', 'AppContext.jsx'), 'utf8')
  const value = /value=\{\{([^}]*)\}\}/.exec(ctx)[1]
  const names = new Set(value.split(',').map((x) => x.trim()).filter((x) => x && !x.startsWith('...')))
  // Keys of the api and helpers objects: "      name: " at the start of a line.
  for (const m of ctx.matchAll(/^ {6}(\w+)(?::|,)/gm)) names.add(m[1])
  return names
}

function filesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(path.join(dir, e.name)) : /\.jsx?$/.test(e.name) ? [path.join(dir, e.name)] : []))
}

test('every value a page reads from useApp() exists in AppContext', () => {
  const have = provided()
  const missing = []
  for (const file of filesUnder(src)) {
    const code = fs.readFileSync(file, 'utf8')
    for (const m of code.matchAll(/const\s*\{([^}]*)\}\s*=\s*useApp\(\)/g)) {
      for (const raw of m[1].split(',')) {
        const name = raw.trim().split(':')[0].trim()
        if (name && !have.has(name)) missing.push(`${path.relative(src, file)}: ${name}`)
      }
    }
  }
  assert.deepEqual(missing, [], `Pages read values AppContext no longer provides:\n${missing.join('\n')}`)
})

test('the guard itself notices a missing value', () => {
  assert.ok(provided().has('accounts'))
  assert.ok(!provided().has('catalogues'))
})
