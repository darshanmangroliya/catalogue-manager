// Settings of the AI Listing Generator, read from backend/.env (or the host's environment variables). They are all
// optional: without them the page says that AI is not set up, and the rest of the app works as before. Keys stay
// on the server and are never sent to the browser.
import '../config/env.js' // loads backend/.env first

export const PROVIDER_IDS = ['gemini', 'groq', 'ollama']

const read = (name, fallback = '') => String(process.env[name] ?? '').trim() || fallback

export function aiConfig() {
  return {
    provider: read('AI_PROVIDER', 'gemini').toLowerCase(),
    // Used only when the main provider has reached its limit or is not answering. Empty: no backup.
    backup: read('AI_BACKUP_PROVIDER').toLowerCase(),
    gemini: { apiKey: read('GEMINI_API_KEY'), model: read('GEMINI_MODEL', 'gemini-3.5-flash-lite') },
    groq: { apiKey: read('GROQ_API_KEY'), model: read('GROQ_MODEL', 'qwen/qwen3.8-27b') },
    // Ollama runs on your own computer and needs no key; it counts as set up once its address is filled in.
    ollama: { url: read('OLLAMA_URL').replace(/\/+$/, ''), model: read('OLLAMA_MODEL', 'qwen3-vl:4b') },
  }
}
