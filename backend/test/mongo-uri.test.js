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
