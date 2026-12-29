import { useState } from 'react'

import { fetchHealth, HttpError } from './api'
import SessionList from './components/sessions/SessionList'
import TrackView from './components/track/TrackView'
import { useFetch, type FetchState } from './hooks/useFetch'

type Health = 'checking' | 'ok' | 'unavailable' | 'unreachable'

const healthDot: Record<Health, { label: string; classes: string }> = {
  checking: {
    label: 'Checking',
    classes: 'bg-gray-400 animate-pulse',
  },
  ok: {
    label: 'OK',
    classes: 'bg-green-500',
  },
  unavailable: {
    label: 'Unavailable',
    classes: 'bg-amber-500',
  },
  unreachable: {
    label: 'Unreachable',
    classes: 'bg-red-500',
  },
}

export default function App() {
  const [selectedSession, setSelectedSession] = useState<string | null>(null)

  const [healthState] = useFetch(fetchHealth, [])
  const health = toHealth(healthState)

  const badge = healthDot[health]

  return (
    <main className="mx-auto my-16 max-w-4xl px-8 font-sans">
      <header className="mb-16 flex justify-between">
        <h1 className="text-4xl">Trikkespor</h1>
        <div className="text-4xl">
          <span className="group relative inline-block align-middle" role="status" tabIndex={0}>
            <span className={`block size-3 rounded-full ${badge.classes}`} aria-hidden="true" />
            <span className="pointer-events-none absolute top-full left-1/2 mt-2 -translate-x-1/2 rounded bg-gray-900/25 px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              {badge.label}
            </span>
          </span>
        </div>
      </header>

      <SessionList selectedId={selectedSession} onSelect={setSelectedSession} />

      {selectedSession && <TrackView key={selectedSession} sessionId={selectedSession} />}
    </main>
  )
}

function toHealth(state: FetchState<unknown>): Health {
  if (state.status === 'loading') return 'checking'
  if (state.status === 'ok') return 'ok'
  return state.error instanceof HttpError ? 'unavailable' : 'unreachable'
}
