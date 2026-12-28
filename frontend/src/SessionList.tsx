import { useEffect, useState, type ReactNode } from 'react'
import { listSessions, type SessionSummary } from './api'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex flex-col">
      <span className="text-[0.6rem] uppercase opacity-50">{label}</span>
      <span className="text-sm">{children}</span>
    </span>
  )
}

function Pill({
  tooltip,
  colorClass = 'bg-gray-200',
  children,
}: {
  tooltip?: string
  colorClass?: string
  children: ReactNode
}) {
  return (
    <span className="group relative inline-block align-middle">
      <span className={`rounded-full px-2 py-0.5 text-xs ${colorClass}`}>{children}</span>
      {tooltip && (
        <span className="pointer-events-none absolute top-full left-1/2 z-50 mt-2 -translate-x-1/2 rounded bg-gray-900 px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100">
          {tooltip}
        </span>
      )}
    </span>
  )
}

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; sessions: SessionSummary[] }

const dateOptions: Intl.DateTimeFormatOptions = {
  dateStyle: 'short',
  timeStyle: 'short',
}

const numberFormatter = new Intl.NumberFormat('nb-NO')

type Props = {
  selectedId: string | null
  onSelect: (id: string) => void
}

export default function SessionList({ selectedId, onSelect }: Props) {
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    const controller = new AbortController()

    listSessions(controller.signal)
      .then((sessions) => setState({ status: 'ok', sessions }))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setState({ status: 'error', message: String(err) })
      })

    return () => controller.abort()
  }, [])

  if (state.status === 'loading') return <p>Loading</p>
  if (state.status === 'error') return <p>Could not load sessions: {state.message}</p>
  if (state.sessions.length === 0) return <p>No sessions yet</p>

  return (
    <ul className="mb-4 grid grid-cols-1 gap-4 rounded-xl border-2 border-gray-200 bg-gray-50 p-4 md:grid-cols-2">
      {state.sessions.map((s) => {
        const selected = s.session_id === selectedId
        return (
          <li key={s.session_id}>
            <button
              type="button"
              onClick={() => onSelect(s.session_id)}
              aria-pressed={selected}
              className={`flex w-full cursor-pointer flex-col gap-2 rounded-md border-2 ${selected ? 'border-gray-300 bg-blue-50' : 'border-gray-200 bg-white'} px-4 py-4 text-left transition-colors duration-150`}
            >
              <Field label="Session">{s.label ?? s.session_id.substring(0, 8)}</Field>

              <Field label="Reading Counts">
                <span className="mt-1 flex items-start gap-1">
                  <Pill tooltip="Motion Readings" colorClass="bg-green-400">
                    {numberFormatter.format(s.motion_count)}
                  </Pill>
                  <Pill tooltip="Location Readings" colorClass="bg-blue-400">
                    {numberFormatter.format(s.location_count)}
                  </Pill>
                  <Pill tooltip="Other Readings" colorClass="bg-orange-400">
                    {numberFormatter.format(s.other_count)}
                  </Pill>
                </span>
              </Field>

              <Field label="Time Range">
                {new Date(s.first_reading).toLocaleString('nb-NO', dateOptions)}
                {' → '}
                {new Date(s.last_reading).toLocaleString('nb-NO', { timeStyle: 'short' })}
              </Field>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
