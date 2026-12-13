// Test setup: an in-memory MongoDB (mongodb-memory-server) and test secrets, so tests never touch
// your real database. The first test run downloads a MongoDB binary (several hundred MB) into the npm cache;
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

// A studio-style saree photo: a model (face, neck, arm) on a beige wall wearing a saree of `saree` colour with
// light dots, so two colours of one design in the same pose can be tried. `scale` < 1 makes the model smaller.
export function modelPhoto({ saree = '#1c2547', dots = '#d8d8d8', scale = 1, width = 900, height = 1200 } = {}) {
  let pattern = ''
  for (let y = 380; y < 1150; y += 40) for (let x = 250; x < 680; x += 40) pattern += `<rect x="${x}" y="${y}" width="10" height="10" fill="${dots}"/>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#e9e4dc"/>
    <g transform="translate(${450 * (1 - scale)},${600 * (1 - scale)}) scale(${scale})">
    <ellipse cx="450" cy="200" rx="80" ry="100" fill="#c68e6a"/><rect x="390" y="290" width="120" height="90" fill="#c68e6a"/>
    <polygon points="250,380 650,380 700,1180 200,1180" fill="${saree}"/>${pattern}
    <rect x="520" y="300" width="160" height="500" fill="${saree}" opacity="0.9"/><rect x="200" y="380" width="50" height="300" fill="#c68e6a"/></g></svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer()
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
