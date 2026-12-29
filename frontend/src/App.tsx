import { useState } from 'react'

import { fetchHealth, HttpError } from './api'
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
          <h1 className="text-center text-4xl">
            <span aria-hidden="true">Tr</span>
            <span className="sr-only">Trikkespor</span>
            <span className="group relative inline-block" role="status" tabIndex={0}>
              <span aria-hidden="true">ı</span>
              <span
                className={`absolute top-[0.26em] left-1/2 size-[0.15em] -translate-1/2 rounded-full ${badge.classes}`}
                aria-hidden="true"
              />
              <span className="pointer-events-none absolute top-full left-1/2 mt-2 -translate-x-1/2 rounded bg-gray-900/25 px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                {badge.label}
              </span>
            </span>
            <span aria-hidden="true">kkespor</span>
          </h1>
        </header>

        <section>
          <h2 className="mb-4 border-b-2 border-gray-100 py-2 text-2xl">Trips</h2>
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
