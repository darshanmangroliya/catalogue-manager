import ApiError from '../utils/ApiError.js'

// Turns Zod issues into { fieldName: "message" } so the form can show them next to each input.
export function zodFields(error) {
  const fields = {}
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_'
    if (!fields[key]) fields[key] = issue.message
  }
  return fields
}

// validate({ body: schema, query: schema, params: schema })
// Replaces req.body with the parsed (trimmed, defaulted) value. Parsed query goes to req.validQuery
// because req.query is read-only in Express 5.
export default function validate(schemas) {
  return (req, _res, next) => {
    for (const part of ['body', 'query', 'params']) {
      const schema = schemas[part]
      if (!schema) continue
      const result = schema.safeParse(req[part] ?? {})
      if (!result.success) {
        const fields = zodFields(result.error)
        const first = Object.values(fields)[0]
        return next(ApiError.badRequest(first || 'Some fields are invalid.', fields))
      }
      if (part === 'body') req.body = result.data
      else if (part === 'query') req.validQuery = result.data
      else req.validParams = result.data
    }
    next()
  }
}
