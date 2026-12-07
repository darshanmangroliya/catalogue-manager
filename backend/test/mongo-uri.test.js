import { test } from 'node:test'
import assert from 'node:assert/strict'
import dotenv from 'dotenv'
import {
  databaseNameFromUri,
  fillPassword,
  hasPasswordPlaceholder,
  isAtlasUri,
  isLocalUri,
  isValidMongoUri,
  redactUri,
  withDefaultDatabase,
} from '../src/config/mongoUri.js'
import { connectOptions } from '../src/config/db.js'
import { cleanFolderPath, setEnvValue } from '../src/scripts/lib/envFile.js'

const atlas = 'mongodb+srv://shop:<db_password>@cluster0.ab1cd.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0'

test('recognises local and Atlas connection strings', () => {
  assert.ok(isValidMongoUri(atlas))
  assert.ok(isValidMongoUri('mongodb://127.0.0.1:27017/catalogue_manager'))
  assert.ok(!isValidMongoUri('https://cloud.mongodb.com'))
  assert.ok(isLocalUri('mongodb://127.0.0.1:27017/catalogue_manager'))
  assert.ok(isLocalUri('mongodb://localhost/x'))
  assert.ok(!isLocalUri(atlas))
  assert.ok(isAtlasUri(atlas))
  assert.ok(!isAtlasUri('mongodb://127.0.0.1:27017/x'))
})

test('Atlas strings without a database get catalogue_manager, others keep theirs', () => {
  assert.equal(databaseNameFromUri(atlas), '')
  assert.equal(
    withDefaultDatabase(atlas),
    'mongodb+srv://shop:<db_password>@cluster0.ab1cd.mongodb.net/catalogue_manager?retryWrites=true&w=majority&appName=Cluster0',
  )
  assert.equal(withDefaultDatabase('mongodb+srv://u:p@c.mongodb.net'), 'mongodb+srv://u:p@c.mongodb.net/catalogue_manager')
  assert.equal(withDefaultDatabase('mongodb://127.0.0.1:27017/mine'), 'mongodb://127.0.0.1:27017/mine')
  assert.deepEqual(connectOptions(atlas).dbName, 'catalogue_manager')
  assert.equal(connectOptions('mongodb://127.0.0.1:27017/mine').dbName, undefined)
})

test('fills the password safely and never prints it', () => {
  assert.ok(hasPasswordPlaceholder(atlas))
  const uri = fillPassword(atlas, 'p@ss:w/rd#1')
  assert.match(uri, /^mongodb\+srv:\/\/shop:p%40ss%3Aw%2Frd%231@cluster0/)
  assert.equal(databaseNameFromUri(withDefaultDatabase(uri)), 'catalogue_manager')
  assert.ok(!redactUri(uri).includes('p%40ss'))
  assert.match(redactUri(uri), /shop:\*\*\*\*@cluster0/)
  assert.equal(redactUri('mongodb://127.0.0.1:27017/x'), 'mongodb://127.0.0.1:27017/x')
})

test('updates one .env value and dotenv reads it back unchanged', () => {
  const before = '# comment\nPORT=4000\nMONGODB_URI=mongodb://127.0.0.1:27017/catalogue_manager\nUPLOADS_DIR=uploads\n'
  const uri = withDefaultDatabase(fillPassword(atlas, 'a&b=c'))
  let after = setEnvValue(before, 'MONGODB_URI', uri)
  after = setEnvValue(after, 'UPLOADS_DIR', 'G:/My Drive/Catalogue Manager #1/photos')
  after = setEnvValue(after, 'NEW_KEY', 'x')
  const parsed = dotenv.parse(after)
  assert.equal(parsed.MONGODB_URI, uri)
  assert.equal(parsed.UPLOADS_DIR, 'G:/My Drive/Catalogue Manager #1/photos')
  assert.equal(parsed.PORT, '4000')
  assert.equal(parsed.NEW_KEY, 'x')
  assert.ok(after.startsWith('# comment\n'))
})

test('cleans folder paths pasted from Explorer or Finder', () => {
  assert.equal(cleanFolderPath('"G:\\My Drive\\CatalogueManager\\photos\\"'), 'G:/My Drive/CatalogueManager/photos')
  assert.equal(cleanFolderPath('/Users/me/My\\ Drive/photos/ '), '/Users/me/My Drive/photos')
  assert.equal(cleanFolderPath('/'), '/')
})

test('fixes a pasted Atlas string whose password has special characters', async () => {
  const { normalizeUri, describeUriProblem } = await import('../src/config/mongoUri.js')
  const host = 'catalogue.krcn8hb.mongodb.net'
  // The bare form Atlas gives out, with a plain password, is left alone (the database name is added later).
  const bare = `mongodb+srv://trendsphere:abc123@${host}/`
  assert.deepEqual(normalizeUri(` "${bare}" `), { uri: bare, changes: [] })
  assert.equal(withDefaultDatabase(bare), `mongodb+srv://trendsphere:abc123@${host}/catalogue_manager`)
  assert.equal(describeUriProblem(bare), '')

  // A raw @ / : # % in the password ("Invalid connection string" from MongoDB) gets URL-encoded.
  const r = normalizeUri(`mongodb+srv://trendsphere:p@ss/w:rd#1%@${host}/?retryWrites=true&w=majority`)
  assert.equal(r.uri, `mongodb+srv://trendsphere:${encodeURIComponent('p@ss/w:rd#1%')}@${host}/?retryWrites=true&w=majority`)
  assert.equal(r.changes.length, 1)
  assert.ok(!redactUri(`mongodb+srv://u:p@ss/x@${host}/`).includes('ss/x'))

  // Already-encoded passwords and the <db_password> placeholder are kept; leftover < > are removed.
  const enc = `mongodb+srv://u:p%40ss@${host}/`
  assert.equal(normalizeUri(enc).uri, enc)
  assert.equal(normalizeUri(atlas).uri, atlas)
  assert.equal(normalizeUri(`mongodb+srv://u:<abc>@${host}/`).uri, `mongodb+srv://u:abc@${host}/`)
  assert.equal(normalizeUri(`mongodb+srv://u:abc@${host}/\n`).uri, `mongodb+srv://u:abc@${host}/`)

  assert.match(describeUriProblem('https://cloud.mongodb.com'), /must start with/)
  assert.match(describeUriProblem('mongodb+srv://u:p@'), /cluster address/)
  assert.match(describeUriProblem(`mongodb+srv://u:p@${host}:27017/`), /port/)
  assert.match(describeUriProblem('mongodb+srv://u:p@catalogue/'), /not a full Atlas address/)
})

test('a malformed string gets a specific hint, not the network checklist', async () => {
  const { connectionHelp } = await import('../src/config/db.js')
  const err = Object.assign(new Error('Invalid connection string'), { name: 'MongoParseError' })
  const help = connectionHelp(atlas, err).join('\n')
  assert.match(help, /not written correctly/)
  assert.doesNotMatch(help, /Network Access/)
})

test('a repeated KEY= line cannot hide the saved value', () => {
  const before = 'MONGODB_URI=mongodb://127.0.0.1:27017/a\r\nPORT=4000\r\nMONGODB_URI=mongodb://127.0.0.1:27017/b\r\n export MONGODB_URI = old\r\n'
  const uri = 'mongodb+srv://u:p@c.abcde.mongodb.net/catalogue_manager'
  const after = setEnvValue(before, 'MONGODB_URI', uri)
  assert.equal(dotenv.parse(after).MONGODB_URI, uri)
  assert.equal(after.match(/MONGODB_URI/g).length, 1)
  assert.equal(dotenv.parse(after).PORT, '4000')
})
