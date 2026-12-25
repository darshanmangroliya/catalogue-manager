import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import Spinner from '../components/ui/Spinner.jsx'
import { apiError } from '../api/client.js'
import { CopyButton } from './parts.jsx'

/**
 * Does one step with any other AI (ChatGPT, the Gemini app …) by copy and paste, for when the free limit is reached.
 *   loadPrompt() gives the text to copy; onAnswer(text) reads the pasted answer; photos: how many to attach there.
 */
export default function AnotherAi({ title, loadPrompt, photos, busy, onAnswer, onClose }) {
  const [prompt, setPrompt] = useState('')
  const [problem, setProblem] = useState('')
  const [answer, setAnswer] = useState('')
  useEffect(() => {
    let open = true
    loadPrompt().then((p) => open && setPrompt(p)).catch((err) => open && setProblem(apiError(err).message))
    return () => { open = false }
  }, []) // the parent gives each step its own key
  return (
    <section aria-label="Use another AI" className="mt-4 rounded-md border border-indigo-200 bg-indigo-50/50 p-4">
      <div className="flex items-start justify-between gap-3">
        <h4 className="text-sm font-semibold text-slate-900">{title} with another AI</h4>
        <button type="button" className="btn-ghost px-1.5 py-1" onClick={onClose} aria-label="Close another AI"><X className="h-4 w-4" /></button>
      </div>
      {problem ? <p className="mt-2 text-sm text-red-700">{problem}</p> : !prompt ? <Spinner /> : (
        <ol className="mt-2 list-decimal space-y-3 pl-5 text-sm text-slate-700">
          <li>
            <div className="flex flex-wrap items-center gap-2">Copy this prompt. <CopyButton text={prompt} label="prompt" /></div>
            <textarea className="input mt-1 text-xs text-slate-500" rows={3} readOnly value={prompt} aria-label="Prompt for the other AI" />
          </li>
          <li>Open the AI you like, paste it{photos ? <>, <b>attach the {photos === 1 ? 'photo' : `${photos} photos`}</b> in the same order</> : ''} and send.</li>
          <li>
            <label htmlFor="ai-answer">Copy its whole answer and paste it here.</label>
            <textarea id="ai-answer" className="input mt-1" rows={5} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="{ … }" />
            <button type="button" className="btn-primary mt-2" disabled={!answer.trim() || busy} onClick={() => onAnswer(answer)}>{busy && <Spinner className="h-4 w-4 text-current" />} Read the answer</button>
          </li>
        </ol>
      )}
    </section>
  )
}
