// Chooses the AI provider. The rest of the feature only calls askAi() and aiStatus(), so a new provider is one more
// file with { id, label, maxImages, missing, model, generate } and one line here.
import { aiConfig } from '../config.js'
import { BASIC, PROVIDER_IDS } from '../engines.js'
import AiUsage from '../models/AiUsage.js'
import { AiError, parseJson } from './errors.js'
import gemini from './gemini.js'
import groq from './groq.js'
import ollama from './ollama.js'

export const BASIC_LABEL = 'Without AI'
const PROVIDERS = { gemini, groq, ollama }

const isOnline = (id) => id !== 'ollama'
// "AI on this computer" promises that nothing goes online, so an online backup never steps in for it.
const backupOf = (cfg, id) => (cfg.backup && cfg.backup !== id && !setupProblem(cfg, cfg.backup) && (isOnline(id) || !isOnline(cfg.backup)) ? cfg.backup : '')
const setupProblem = (cfg, id) =>
  PROVIDERS[id] ? (cfg.localOnly && isOnline(id) ? 'Online AI is switched off (AI_LOCAL_ONLY in backend/.env).' : PROVIDERS[id].missing(cfg)) : `AI_PROVIDER in backend/.env is “${id}”. Use one of: ${PROVIDER_IDS.join(', ')}.`

/** The ways to write a listing, for the seller to choose from: { id, label, model, online, ready, message, maxImages, usedToday }. */
async function engines(cfg) {
  const ids = PROVIDER_IDS.filter((id) => id !== 'groq' || cfg.groq.apiKey || cfg.provider === 'groq')
  const list = await Promise.all(ids.map(async (id) => {
    const p = PROVIDERS[id]
    const message = setupProblem(cfg, id) || (p.problem ? await p.problem(cfg) : '')
    return { id, label: p.label, model: p.model(cfg), online: isOnline(id), ready: !message, message, backup: PROVIDERS[backupOf(cfg, id)]?.label || '', maxImages: p.maxImages, usedToday: await AiUsage.today(id) }
  }))
  return [...list, { id: BASIC, label: BASIC_LABEL, model: '', online: false, ready: true, message: '', maxImages: 8, usedToday: 0 }]
}

/** What the page shows about the AI: whether it is set up, which one, and the requests sent today. Never a key. */
export async function aiStatus() {
  const cfg = aiConfig()
  const problem = setupProblem(cfg, cfg.provider)
  const main = PROVIDERS[cfg.provider]
  const backup = main && PROVIDERS[backupOf(cfg, cfg.provider)]
  return {
    configured: !problem,
    message: problem,
    provider: main?.label || '',
    model: main?.model(cfg) || '',
    maxImages: main?.maxImages || 0,
    backup: backup?.label || '',
    usedToday: main ? await AiUsage.today(main.id) : 0,
    main: cfg.provider,
    localOnly: cfg.localOnly,
    engines: await engines(cfg),
  }
}

/** Another AI's answer, copied and pasted by the seller: checked the same way, without a request to any service. */
export function readAnswer(answer, check) {
  // Some AIs write a sentence before or after the JSON.
  const from = answer.indexOf('{')
  const to = answer.lastIndexOf('}')
  let data = null
  if (from >= 0 && to > from) try { data = parseJson('', answer.slice(from, to + 1)) } catch { /* handled below */ }
  if (!data) throw new AiError('answer', 'That answer could not be read. Copy the whole answer of the other AI, from the first { to the last }, and paste it again.')
  const out = check(data)
  if (!out) throw new AiError('answer', 'Part of the answer is missing. Ask the other AI to “give the complete JSON again”, then paste the new answer.')
  return { data: out, provider: 'Another AI', model: '' }
}

/**
 * Sends one request and returns { data, provider, model }. `check(data)` turns the raw answer into the wanted shape,
 * or returns null when it can't be used. `engine` is the provider picked in the window (default: AI_PROVIDER). The backup is tried only when the main provider is at its limit or down.
 */
export async function askAi({ engine, system, prompt, images = [], schema, check }) {
  const cfg = { ...aiConfig(), ...(engine && { provider: engine }) }
  const problem = setupProblem(cfg, cfg.provider)
  if (problem) throw new AiError('setup', `AI is not set up yet. ${problem}`)
  const ids = [cfg.provider, backupOf(cfg, cfg.provider)].filter(Boolean)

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
