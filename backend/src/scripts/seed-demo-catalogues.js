// Optional: adds the 12 sample sarees from the mockup as catalogues, each with 3 placeholder images,
// so you can try search, filters, images and bulk actions. Skips any SKU that already exists.
// Remove them later with `npm run clear:demo-data` (or from the Catalogues page: select → Delete drafts).
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import env, { paths } from '../config/env.js'
import { connectDB, disconnectDB } from '../config/db.js'
import Product from '../models/Product.js'
import CatalogueImage from '../models/CatalogueImage.js'
import { createProductWithCatalogue, refreshImages } from '../services/catalogue.service.js'
import { processImage, saveImageFiles } from '../services/image.service.js'

const samples = JSON.parse(fs.readFileSync(path.join(paths.backendRoot, 'src', 'scripts', 'demo-data', 'sarees.json'), 'utf8'))

const placeholder = (hex, variant) => {
  const shapes = [
    `<rect x="0" y="1000" width="900" height="200" fill="#f5c542"/><rect x="0" y="960" width="900" height="20" fill="#f5c542"/>`,
    `<circle cx="450" cy="420" r="230" fill="#f5c542" opacity="0.85"/><circle cx="450" cy="420" r="150" fill="${hex}"/>`,
    `<path d="M0 1200 L450 300 L900 1200 Z" fill="#ffffff" opacity="0.25"/><rect x="0" y="1100" width="900" height="100" fill="#f5c542"/>`,
  ]
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><rect width="900" height="1200" fill="${hex}"/>` +
      `<g opacity="0.18">${Array.from({ length: 30 }, (_, i) => `<line x1="${i * 60 - 600}" y1="0" x2="${i * 60}" y2="1200" stroke="#fff" stroke-width="10"/>`).join('')}</g>` +
      `${shapes[variant]}</svg>`,
  )
}

try {
  await connectDB(env.MONGODB_URI)
  let added = 0
  for (const s of samples) {
    if (await Product.exists({ sku: s.sku })) continue
    const product = {
      name: s.name,
      sku: s.sku,
      category: 'Sarees',
      fabric: s.fabric,
      colour: s.colour,
      colourHex: s.hex,
      pattern: s.pattern,
      sareeLength: s.length,
      blouse: s.blouseIncluded ? { piece: 'Unstitched', length: 0.8, details: s.blouse } : { piece: 'Not included' },
      description: s.description.length >= 30 ? s.description : `${s.description} Comes neatly packed.`,
      price: s.price,
      mrp: s.mrp,
      hsn: s.hsn,
      gst: s.gst,
      weight: s.weight,
      dimensions: s.dims,
    }
    const cat = await createProductWithCatalogue({ product, marketplaceAttributes: { flipkart: { Brand: 'Generic' }, meesho: {} } })
    for (let i = 0; i < 3; i++) {
      const processed = await processImage(await sharp(placeholder(s.hex, i)).jpeg().toBuffer(), `sample-${i + 1}.jpg`)
      const files = await saveImageFiles(cat._id, processed)
      await CatalogueImage.create({ catalogue: cat._id, product: cat.product._id, position: i, originalName: `sample-${i + 1}.jpg`, ...files, ...processed, full: undefined, thumb: undefined })
    }
    await refreshImages(cat)
    added++
  }
  console.log(`Added ${added} sample catalogue(s) as drafts with placeholder images.`)
} catch (err) {
  console.error(err.message)
  process.exitCode = 1
} finally {
  await disconnectDB().catch(() => {})
}
