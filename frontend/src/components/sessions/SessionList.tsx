import { useState } from 'react'

import { listSessions, type SessionSummary } from '../../api'
import { useFetch } from '../../hooks/useFetch'
import SessionCard from './SessionCard'

type Props = {
  selectedId: string | null
  onSelect: (id: string | null) => void
}

export default function SessionList({ selectedId, onSelect }: Props) {
  const [showHidden, setShowHidden] = useState(false)
  const [visible, updateVisible] = useFetch((signal) => listSessions(false, signal), [])
  const [hidden, updateHidden] = useFetch((signal) => listSessions(true, signal), [])

  const state = showHidden ? hidden : visible
  const updateShown = showHidden ? updateHidden : updateVisible
  const updateOther = showHidden ? updateVisible : updateHidden
  const hiddenCount = hidden.status === 'ok' ? hidden.data.length : 0

  function replace(updated: SessionSummary) {
    updateShown((sessions) =>
      sessions.map((s) => (s.session_id === updated.session_id ? updated : s)),
    )
  }

  function remove(id: string) {
    updateShown((sessions) => sessions.filter((s) => s.session_id !== id))
    if (id === selectedId) onSelect(null)
  }

  function move(session: SessionSummary) {
    remove(session.session_id)
    updateOther((sessions) =>
      [...sessions, session].sort((a, b) => b.first_reading.localeCompare(a.first_reading)),
    )
  }

  function toggleHidden() {
    setShowHidden(!showHidden)
    onSelect(null)
  }

  return (
    <>
      <header className="mb-4 flex flex-row items-baseline justify-between border-b-2 border-gray-100 py-2">
        <h2 className="text-2xl">Trips</h2>
        {(showHidden || hiddenCount > 0) && (
          <button
            type="button"
            onClick={toggleHidden}
            className="cursor-pointer text-xs underline opacity-40 transition-opacity duration-200 hover:opacity-60"
          >
            {showHidden ? '← Back to trips' : `Show hidden (${hiddenCount})`}
          </button>
        )}
      </header>

      {state.status === 'loading' && <p>Loading</p>}
      {state.status === 'error' && <p>Could not load sessions: {state.error.message}</p>}
      {state.status === 'ok' && state.data.length === 0 && (
        <div className="flex w-full items-center justify-center rounded-xl bg-gray-50 py-16">
          {showHidden ? 'No hidden trips' : 'No trips yet'}
        </div>
      )}
      {state.status === 'ok' && (
        <ul className="mb-4 grid grid-cols-1 gap-4">
          {state.data.map((s) => (
            <SessionCard
              key={s.session_id}
              session={s}
              hidden={showHidden}
              selected={s.session_id === selectedId}
              onSelect={onSelect}
              onChanged={replace}
              onMoved={move}
              onDeleted={() => remove(s.session_id)}
            />
          ))}
        </ul>
      )}
    </>
  )
}
