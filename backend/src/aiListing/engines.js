// The ways to write a listing. "Without AI" (basicWriter.js) is always there: fixed rules, no service.
export const PROVIDER_IDS = ['gemini', 'groq', 'ollama']
export const BASIC = 'basic'
export const ENGINES = [...PROVIDER_IDS, BASIC]
