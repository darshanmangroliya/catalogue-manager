import { AiError, parseJson, postJson, refused, unavailable } from './errors.js'

// Ollama: a free AI model on your own computer. No request limit and nothing leaves the computer, but it is slower, so
// it gets a longer wait and fewer photos. The default model is small enough for 8 GB of memory; it looks at photos and
// rewrites one text at a time. The full listing is written by basicWriter.js (see service.js).
const label = 'Ollama'

const needsModel = (model) => `Ollama does not have the model yet. Run this once in a terminal: ollama pull ${model}`

// Ollama must really be on this computer: its address can't point elsewhere, and its "cloud" models, which run on
// Ollama's own servers, are refused.
function notLocal({ url, model }) {
  let host = ''
  try { host = new URL(url).hostname } catch { /* not an address: refused below */ }
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) return 'OLLAMA_URL in backend/.env must be on this computer, such as http://127.0.0.1:11434. Nothing was sent.'
  return /[:-]cloud$/i.test(model) ? `“${model}” runs on Ollama's servers, not on this computer. Choose another OLLAMA_MODEL in backend/.env. Nothing was sent.` : ''
}

export default {
  id: 'ollama',
  label,
  maxImages: 2,
  missing: (cfg) => notLocal(cfg.ollama),
  /** Whether Ollama is running here and has the model: '' or what to do. */
  async problem(cfg) {
    const { url, model } = cfg.ollama
    try {
      const res = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(1500), redirect: 'error' })
      const names = (await res.json()).models.map((m) => m.name)
      return names.includes(model) || names.includes(`${model}:latest`) ? '' : needsModel(model)
    } catch {
      return 'Ollama is not running on this computer. Install it from ollama.com, open it, then open this window again.'
    }
  },
  model: (cfg) => cfg.ollama.model,
  async generate(cfg, { system, prompt, images = [], schema }) {
    const { url, model } = cfg.ollama
    const res = await postJson(label, `${url}/api/chat`, {
      timeout: 280000,
      body: {
        model,
        stream: false,
        think: false, // the answer only, which is much quicker
        options: { num_ctx: 8192 },
        format: schema,
        messages: [{ role: 'system', content: system }, { role: 'user', content: prompt, ...(images.length ? { images: images.map((i) => i.data) } : {}) }],
      },
    })
    if (res.status === 404) throw new AiError('setup', needsModel(model))
    if (res.status >= 500) throw unavailable(label)
    if (res.status !== 200) throw refused(label)
    return parseJson(label, res.body.message?.content)
  },
}
