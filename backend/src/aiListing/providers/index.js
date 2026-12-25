// Chooses the AI provider. The rest of the feature only calls askAi() and aiStatus(), so a new provider is one more
// file with { id, label, maxImages, missing, model, generate } and one line here.
import { aiConfig, PROVIDER_IDS } from '../config.js'
import AiUsage from '../models/AiUsage.js'
import { AiError } from './errors.js'
import gemini from './gemini.js'
import groq from './groq.js'
import ollama from './ollama.js'

const PROVIDERS = { gemini, groq, ollama }

const setupProblem = (cfg, id) =>
  PROVIDERS[id] ? PROVIDERS[id].missing(cfg) : `AI_PROVIDER in backend/.env is “${id}”. Use one of: ${PROVIDER_IDS.join(', ')}.`

/** What the page shows about the AI: whether it is set up, which one, and the requests sent today. Never a key. */
export async function aiStatus() {
  const cfg = aiConfig()
  const problem = setupProblem(cfg, cfg.provider)
  const main = PROVIDERS[cfg.provider]
  const backup = cfg.backup && cfg.backup !== cfg.provider && !setupProblem(cfg, cfg.backup) ? PROVIDERS[cfg.backup] : null
  return {
    configured: !problem,
    message: problem,
    provider: main?.label || '',
    model: main?.model(cfg) || '',
    maxImages: main?.maxImages || 0,
    backup: backup?.label || '',
    usedToday: main ? await AiUsage.today(main.id) : 0,
    private: main?.id === 'ollama',
  }
}

/**
 * Sends one request and returns { data, provider, model }. `check(data)` turns the raw answer into the wanted shape,
 * or returns null when it can't be used. The backup is tried only when the main provider is at its limit or down.
 */
export async function askAi({ system, prompt, images = [], schema, check }) {
  const cfg = aiConfig()
  const problem = setupProblem(cfg, cfg.provider)
  if (problem) throw new AiError('setup', `AI is not set up yet. ${problem}`)
  const ids = [cfg.provider]
  if (cfg.backup && cfg.backup !== cfg.provider && !setupProblem(cfg, cfg.backup)) ids.push(cfg.backup)

  let first
  for (const id of ids) {
    const p = PROVIDERS[id]
    try {
      await AiUsage.add(id)
      const data = check(await p.generate(cfg, { system, prompt, images: images.slice(0, p.maxImages), schema }))
      if (!data) throw new AiError('answer', `${p.label} left out part of the answer. Press the button again.`)
      return { data, provider: p.label, model: p.model(cfg) }
    } catch (err) {
      first ||= err
      if (!(err instanceof AiError) || !err.tryBackup) throw first
    }
  }
  throw first
}
