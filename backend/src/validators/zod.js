import { z } from 'zod'

// Friendlier default messages for missing / wrong-type fields across every schema.
z.config({
  customError: (issue) => {
    if (issue.code === 'invalid_type') {
      return issue.input === undefined || issue.input === null ? 'This field is required' : `Expected ${issue.expected}`
    }
    return undefined // keep Zod's message or the one written in the schema
  },
})

export { z }
