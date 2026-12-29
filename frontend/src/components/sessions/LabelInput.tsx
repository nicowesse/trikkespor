import { useRef, useState } from 'react'

import { updateSession, type SessionSummary } from '../../api'

export default function LabelInput({
  session,
  onSaved,
}: {
  session: SessionSummary
  onSaved: (updated: SessionSummary) => void
}) {
  const saved = session.label ?? ''
  const [draft, setDraft] = useState(saved)
  const [error, setError] = useState<string | null>(null)
  const cancelling = useRef(false)

  async function save() {
    if (cancelling.current) {
      cancelling.current = false
      return
    }
    const label = draft.trim()
    if (label === saved) return

    try {
      const updated = await updateSession(session.session_id, { label: label || null })
      setDraft(updated.label ?? '')
      setError(null)
      onSaved(updated)
    } catch (err) {
      setDraft(saved)
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <input
      value={draft}
      placeholder={session.session_id.substring(0, 8)}
      aria-label="Session name"
      maxLength={200}
      title={error ?? undefined}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => void save()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          cancelling.current = true
          setDraft(saved)
          e.currentTarget.blur()
        }
      }}
      className={`relative z-10 w-full rounded border bg-transparent px-0 py-1 text-sm transition-all duration-100 hover:bg-white hover:px-2 focus:bg-white focus:px-2 focus:outline-none ${error ? 'border-red-400' : 'border-transparent hover:border-gray-300 focus:border-gray-400'}`}
    />
  )
}
