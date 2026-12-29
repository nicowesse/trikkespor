import { useState } from 'react'

import { fetchHealth, HttpError } from './api'
import Logo from './components/Logo'
import SessionList from './components/sessions/SessionList'
import TrackView from './components/track/TrackView'
import { useFetch, type FetchState } from './hooks/useFetch'

type Health = 'checking' | 'ok' | 'unavailable' | 'unreachable'

const healthDot: Record<Health, { label: string; classes: string }> = {
  checking: {
    label: 'Checking',
    classes: 'bg-orange-400 animate-pulse',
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
    <main className="flex h-dvh w-full flex-row font-sans">
      <aside className="w-md shrink-0 overflow-y-auto border-r border-gray-200 p-4">
        <header className="py-10 pt-6">
          <Logo label={badge.label} className={badge.classes} />
        </header>

        <section>
          <SessionList selectedId={selectedSession} onSelect={setSelectedSession} />
        </section>
      </aside>

      <section className="size-full">
        <TrackView sessionId={selectedSession} />
      </section>
    </main>
  )
}

function toHealth(state: FetchState<unknown>): Health {
  if (state.status === 'loading') return 'checking'
  if (state.status === 'ok') return 'ok'
  return state.error instanceof HttpError ? 'unavailable' : 'unreachable'
}
