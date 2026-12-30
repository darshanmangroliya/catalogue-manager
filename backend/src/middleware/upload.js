import multer from 'multer'
import env from '../config/env.js'
import ApiError from '../utils/ApiError.js'
import { MAX_IMAGES } from '../validators/catalogue.schemas.js'
import { IMAGE_RULES } from '../services/image.service.js'

// Files are held in memory only while Sharp processes them; only the compressed result is written to disk.
const memory = multer.memoryStorage()

const imageUpload = multer({
  storage: memory,
  limits: { fileSize: env.MAX_IMAGE_MB * 1024 * 1024, files: MAX_IMAGES, fields: 10 },
  fileFilter: (_req, file, cb) => {
    // First quick check on the declared type; Sharp then decodes the file to be sure.
    if (IMAGE_RULES.mimeTypes.includes(file.mimetype)) return cb(null, true)
    cb(ApiError.badRequest(`${file.originalname}: only JPG, PNG or WEBP images are allowed.`))
  },
})

function csvFilter(_req, file, cb) {
  if (/\.csv$/i.test(file.originalname) || /csv|text\/plain|vnd\.ms-excel/.test(file.mimetype)) return cb(null, true)
  cb(ApiError.badRequest('Choose a .csv file. In Excel use File → Save As → "CSV UTF-8 (Comma delimited)".'))
}

const csvUpload = multer({
  storage: memory,
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: csvFilter,
})

// Listing exports from the seller panels can be large (thousands of rows), so they get a higher limit.
// Meesho's may be Excel; the import itself refuses Excel for Flipkart accounts.
const listingsCsvUpload = multer({
  storage: memory,
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: (req, file, cb) => (/\.xlsx?$/i.test(file.originalname) ? cb(null, true) : csvFilter(req, file, cb)),
})

// Turns Multer's own errors (too large, too many files) into friendly 400 messages.
function wrap(handler, overrides = {}) {
  return (req, res, next) =>
    handler(req, res, (err) => {
      if (!err) return next()
      if (err instanceof ApiError) return next(err)
      if (err instanceof multer.MulterError) {
        const messages = {
          LIMIT_FILE_SIZE: `A file is larger than ${env.MAX_IMAGE_MB} MB.`,
          LIMIT_FILE_COUNT: `You can upload at most ${MAX_IMAGES} images at a time.`,
          LIMIT_UNEXPECTED_FILE: 'Unexpected file field in the upload.',
        }
        return next(ApiError.badRequest(overrides[err.code] || messages[err.code] || err.message))
      }
      next(err)
    })
}

// Marketplace template files. Meesho's are about 1 MB; Flipkart's can be bigger. Flipkart names its templates
// .xls although most are really .xlsx inside, so .xls is let through and the contents are checked when read.
const templateUpload = multer({
  storage: memory,
  limits: { fileSize: 25 * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: (_req, file, cb) => {
    if (/\.xlsx?$/i.test(file.originalname)) return cb(null, true)
    cb(ApiError.badRequest('Choose the .xlsx template file you downloaded from the seller panel.'))
  },
})
export const uploadTemplate = wrap(templateUpload.single('file'), {
  LIMIT_FILE_SIZE: 'The template file is larger than 25 MB.',
  LIMIT_FILE_COUNT: 'Choose one template file.',
})

export const uploadImages = wrap(imageUpload.array('images', MAX_IMAGES))
export const uploadCsv = wrap(csvUpload.single('file'), {
  LIMIT_FILE_SIZE: 'The CSV file is larger than 2 MB. Split it into smaller files.',
  LIMIT_FILE_COUNT: 'Choose one CSV file.',
})
export const uploadListingsCsv = wrap(listingsCsvUpload.single('file'), {
  LIMIT_FILE_SIZE: 'The file is larger than 10 MB. Split it into smaller files.',
  LIMIT_FILE_COUNT: 'Choose one file.',
})

// The QC result file a seller panel gives back (the template with the marketplace's result columns filled in).
const resultUpload = multer({
  storage: memory,
  limits: { fileSize: 25 * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: (_req, file, cb) => {
    if (/\.xlsx?$/i.test(file.originalname)) return cb(null, true)
    cb(ApiError.badRequest('Choose the Excel (.xlsx or .xls) result file you downloaded from the seller panel.'))
  },
})
export const uploadResultFile = wrap(resultUpload.single('file'), {
  LIMIT_FILE_SIZE: 'The result file is larger than 25 MB.',
  LIMIT_FILE_COUNT: 'Choose one result file.',
})

// Reports downloaded from a seller panel (Meesho returns or orders): .csv or .xlsx, read and not stored.
const reportUpload = multer({
  storage: memory,
  limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: (_req, file, cb) => {
    if (/\.(csv|xlsx)$/i.test(file.originalname)) return cb(null, true)
    cb(ApiError.badRequest('Choose the report as a .csv or .xlsx file, as downloaded from the Supplier Panel.'))
  },
})
export const uploadReport = wrap(reportUpload.single('file'), {
  LIMIT_FILE_SIZE: 'The report is larger than 20 MB. Download a shorter date range.',
  LIMIT_FILE_COUNT: 'Choose one report file.',
})

// The blocked words list as Excel or CSV (Settings → Listing words → Import).
const wordListUpload = multer({
  storage: memory,
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: (_req, file, cb) => (/\.(csv|xlsx)$/i.test(file.originalname) ? cb(null, true) : cb(ApiError.badRequest('Choose a .xlsx or .csv file. Export the list first to get the right columns.'))),
})
export const uploadWordList = wrap(wordListUpload.single('file'), {
  LIMIT_FILE_SIZE: 'The file is larger than 2 MB.',
  LIMIT_FILE_COUNT: 'Choose one file.',
})
