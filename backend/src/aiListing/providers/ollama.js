import { badModel, parseJson, postJson, refused, unavailable } from './errors.js'

// Ollama: a free AI model on your own computer. No request limit and nothing leaves the computer, but it needs a
// good graphics card and is slower, so it gets a longer wait and fewer photos.
const label = 'Ollama'

export default {
  id: 'ollama',
  label,
  maxImages: 3,
  missing: (cfg) => (cfg.ollama.url ? '' : 'Add OLLAMA_URL (usually http://127.0.0.1:11434) to backend/.env, then restart the app.'),
  model: (cfg) => cfg.ollama.model,
  async generate(cfg, { system, prompt, images = [], schema }) {
    const { url, model } = cfg.ollama
    const res = await postJson(label, `${url}/api/chat`, {
      timeout: 280000,
      body: {
        model,
        stream: false,
        format: schema,
        messages: [{ role: 'system', content: system }, { role: 'user', content: prompt, ...(images.length ? { images: images.map((i) => i.data) } : {}) }],
      },
    })
    if (res.status === 404) throw badModel(label, model, 'OLLAMA_MODEL')
    if (res.status >= 500) throw unavailable(label)
    if (res.status !== 200) throw refused(label)
    return parseJson(label, res.body.message?.content)
  },
}
