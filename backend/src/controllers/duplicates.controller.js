import DuplicateCheck from '../models/DuplicateCheck.js'
import ApiError from '../utils/ApiError.js'
import { decideMatch, runAndSaveCheck, undoDecision } from '../services/duplicate.service.js'

// POST /api/duplicates/check  { catalogueIds, accountIds }   optional header Idempotency-Key
// Sending the same Idempotency-Key again (double click, retry after a timeout) returns the same saved run.
export async function check(req, res) {
  const key = req.get('Idempotency-Key')
  if (key && !/^[A-Za-z0-9_-]{8,100}$/.test(key)) throw ApiError.badRequest('Invalid Idempotency-Key header.')
  const { check: run, repeated } = await runAndSaveCheck({ ...req.body, requestKey: key || null, user: req.user })
  res.status(repeated ? 200 : 201).json({ check: run.toPublic(), repeated })
}

// GET /api/duplicates/checks/:id
export async function getCheck(req, res) {
  const run = await DuplicateCheck.findById(req.params.id)
  if (!run) throw ApiError.notFound('This duplicate check was not found. Checks are kept for 30 days.')
  res.json({ check: run.toPublic() })
}

// POST /api/duplicates/decisions  { catalogueId, accountId, matchKey, decision: 'same' | 'different', note? }
export async function decide(req, res) {
  const row = await decideMatch({ ...req.body, user: req.user })
  res.json({ result: row })
}

// DELETE /api/duplicates/decisions/:id
export async function undo(req, res) {
  const row = await undoDecision(req.params.id)
  res.json({ result: row })
}
