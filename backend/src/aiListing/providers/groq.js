import { badKey, badModel, dayLimit, minuteLimit, paidPlan, parseJson, postJson, refused, unavailable } from './errors.js'

// Groq (free plan). Its vision model takes 3 photos per request, but each photo is about 2,000 tokens of a small
// per-minute allowance, so 2 are sent.
const label = 'Groq'

function problem({ status, body, headers }, model) {
  const text = JSON.stringify(body?.error || {})
  if (status === 402) return paidPlan(label)
  if (status === 429) {
    if (/per day|\((?:RPD|TPD)\)/i.test(text)) return dayLimit(label)
    return minuteLimit(label, Math.ceil(Number(headers.get('retry-after'))) || 0)
  }
  if (status === 413) return minuteLimit(label, 0)
  if (status === 401 || status === 403) return badKey(label, 'GROQ_API_KEY')
  if (status === 404) return badModel(label, model, 'GROQ_MODEL')
  if (status >= 500) return unavailable(label)
  return refused(label)
}

export default {
  id: 'groq',
  label,
  maxImages: 2,
  missing: (cfg) => (cfg.groq.apiKey ? '' : 'Add GROQ_API_KEY to backend/.env, then restart the app.'),
  model: (cfg) => cfg.groq.model,
  async generate(cfg, { system, prompt, images = [], schema }) {
    const { apiKey, model } = cfg.groq
    const res = await postJson(label, 'https://api.groq.com/openai/v1/chat/completions', {
      headers: { Authorization: `Bearer ${apiKey}` },
      body: {
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: [{ type: 'text', text: prompt }, ...images.map((i) => ({ type: 'image_url', image_url: { url: `data:${i.mimeType};base64,${i.data}` } }))] },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'listing', strict: true, schema } },
      },
    })
    if (res.status !== 200) throw problem(res, model)
    return parseJson(label, res.body.choices?.[0]?.message?.content)
  },
}
