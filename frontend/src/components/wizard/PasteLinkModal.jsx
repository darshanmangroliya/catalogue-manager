import { useEffect, useState } from 'react'
import Modal from '../ui/Modal.jsx'

// Photos that are already online: paste their links, one per line. `room` is how many more photos the colour takes.
export default function PasteLinkModal({ open, room, onClose, onAdd }) {
  const [text, setText] = useState('')
  useEffect(() => { if (open) setText('') }, [open])
  const links = text.split(/\s+/).filter(Boolean)
  const bad = links.filter((l) => !/^https?:\/\/\S+$/.test(l))
  return (
    <Modal open={open} onClose={onClose} title="Add photos by link" subtitle={`Room for ${room} more photo${room === 1 ? '' : 's'}`}
      footer={<>
        <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary" disabled={!links.length || bad.length > 0} onClick={() => onAdd(links)}>Add {links.length > 1 ? `${Math.min(links.length, room)} photos` : 'photo'}</button>
      </>}>
      <label className="label" htmlFor="paste-links">Image links, one per line</label>
      <textarea id="paste-links" rows={4} autoFocus className={`input ${bad.length ? 'input-error' : ''}`} value={text} onChange={(e) => setText(e.target.value)} placeholder="https://…" aria-describedby="paste-links-help" />
      <p id="paste-links-help" className={`mt-1 text-xs ${bad.length ? 'text-red-700' : 'text-slate-500'}`}>
        {bad.length ? `Not a web link: ${bad[0]}. A link starts with https://` : links.length > room ? `Only the first ${room} fit.` : 'The link must open the picture itself, not a page around it.'}
      </p>
    </Modal>
  )
}
