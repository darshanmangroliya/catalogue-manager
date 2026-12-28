import ApiError from '../utils/ApiError.js'
import { MAX_REPORT_ROWS, readReportTable } from '../services/reportTable.service.js'

// POST /api/reports/table  (multipart "file": a .csv or .xlsx report) → { rows, sheet, truncated }
export async function table(req, res) {
  if (!req.file) throw ApiError.badRequest('Choose the report file (.csv or .xlsx).')
  const { rows, sheet } = await readReportTable(req.file.buffer, req.file.originalname)
  if (rows.length < 2) throw ApiError.badRequest('The report has no rows under its header row.')
  res.json({ rows: rows.slice(0, MAX_REPORT_ROWS + 1), sheet, truncated: rows.length > MAX_REPORT_ROWS + 1 })
}
