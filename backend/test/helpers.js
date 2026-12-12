// Test setup: an in-memory MongoDB (mongodb-memory-server) and test secrets, so tests never touch
// your real database. The first test run downloads a MongoDB binary (~100 MB) into the npm cache;
// npm install skips that download (see "config.mongodbMemoryServer" in package.json).
import './env.js'
import fs from 'node:fs'
import { MongoMemoryServer } from 'mongodb-memory-server'
import mongoose from 'mongoose'
import sharp from 'sharp'

let mongo

export async function startTestApp() {
  mongo = await MongoMemoryServer.create()
  await mongoose.connect(mongo.getUri())
  const { createApp } = await import('../src/app.js')
  return createApp()
}

export async function stopTestApp() {
  await mongoose.disconnect()
  await mongo?.stop()
  fs.rmSync(process.env.UPLOADS_DIR, { recursive: true, force: true })
}

export async function clearDB() {
  const { collections } = mongoose.connection
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})))
}

export const owner = { name: 'Store Owner', email: 'owner@example.com', password: 'sup3r-secret' }

// A test "photo": a coloured saree-sized image with a couple of shapes so each colour gives a different picture.
export function testImage({ colour = 'maroon', width = 900, height = 1200, format = 'jpeg', shape = 0 } = {}) {
  const shapes = [
    `<circle cx="${width * 0.3}" cy="${height * 0.3}" r="${width * 0.2}" fill="gold"/><rect x="${width * 0.5}" y="${height * 0.6}" width="${width * 0.3}" height="${height * 0.3}" fill="navy"/>`,
    `<rect x="${width * 0.1}" y="${height * 0.1}" width="${width * 0.2}" height="${height * 0.8}" fill="white"/><circle cx="${width * 0.7}" cy="${height * 0.2}" r="${width * 0.15}" fill="green"/>`,
    `<polygon points="0,${height} ${width / 2},0 ${width},${height}" fill="orange"/>`,
  ]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${colour}"/>${shapes[shape % shapes.length]}</svg>`
  return sharp(Buffer.from(svg))[format]().toBuffer()
}

// Every field a Ready catalogue needs.
export const fullProduct = {
  name: 'Kanjivaram Pure Silk Saree with Zari Border',
  sku: 'sr-knj-slk-001',
  category: 'Sarees',
  fabric: 'Silk',
  colour: 'Maroon',
  colourHex: '#7f1d1d',
  pattern: 'Woven Zari',
  sareeLength: 5.5,
  blouse: { piece: 'Unstitched', length: 0.8, details: 'Contrast gold' },
  description: 'Traditional Kanjivaram pure silk saree with rich gold zari border and pallu.',
  price: 4499,
  mrp: 8999,
  hsn: '5007',
  gst: 5,
  weight: 750,
  dimensions: { l: 35, w: 28, h: 5 },
}
