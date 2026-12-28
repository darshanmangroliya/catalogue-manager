import { badAnswer, badKey, badModel, dayLimit, minuteLimit, paidPlan, parseJson, postJson, refused, unavailable } from './errors.js'

// Google Gemini API (free tier). Google shows your own limits in AI Studio; the daily count starts again at
// midnight Pacific time.
const label = 'Gemini'
const RESET = 'It starts again at midnight Pacific time (12:30 or 1:30 PM in India).'

function problem({ status, body }, model) {
  const text = JSON.stringify(body?.error || {})
  if (status === 402) return paidPlan(label)
  if (status === 429) {
    if (/PerDay|quota_exceeded/i.test(text)) return dayLimit(label, RESET)
    const seconds = /"retryDelay":"(\d+)/.exec(text)?.[1]
    return minuteLimit(label, seconds ? Number(seconds) + 1 : 0)
  }
  if (status === 401 || status === 403 || /API_KEY_INVALID|API key not valid|API key expired/i.test(text)) return badKey(label, 'GEMINI_API_KEY')
  if (status === 404) return badModel(label, model, 'GEMINI_MODEL')
  if (status >= 500 || status === 408) return unavailable(label)
  return refused(label)
}

export default {
  id: 'gemini',
  label,
  maxImages: 8,
  missing: (cfg) => (cfg.gemini.apiKey ? '' : 'Add GEMINI_API_KEY to backend/.env, then restart the app.'),
  model: (cfg) => cfg.gemini.model,
  async generate(cfg, { system, prompt, images = [], schema }) {
    const { apiKey, model } = cfg.gemini
    const res = await postJson(label, `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      headers: { 'x-goog-api-key': apiKey },
      body: {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [...images.map((i) => ({ inlineData: { mimeType: i.mimeType, data: i.data } })), { text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema },
      },
    })
    if (res.status !== 200) throw problem(res, model)
    const answer = res.body.candidates?.[0]
    if (res.body.promptFeedback?.blockReason || /SAFETY|PROHIBITED|BLOCKLIST|RECITATION/.test(answer?.finishReason || '')) throw refused(label)
    const text = (answer?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('')
    if (!text) throw badAnswer(label)
    return parseJson(label, text)
  },
}
