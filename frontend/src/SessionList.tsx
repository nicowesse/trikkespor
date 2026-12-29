import { useEffect, useState, type ReactNode } from 'react'
import { listSessions, type SessionSummary } from './api'
import { twMerge } from 'tailwind-merge'
import LabelInput from './components/LabelInput'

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
  className,
  children,
}: {
  tooltip?: string
  className?: string
  children: ReactNode
}) {
  return (
    <span className="group relative z-10 inline-block align-middle">
      <span className={twMerge('rounded-full bg-gray-200 px-2 py-0.5 text-xs', className)}>
        {children}
      </span>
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

  function replaceSession(updated: SessionSummary) {
    setState((prev) =>
      prev.status === 'ok'
        ? {
            ...prev,
            sessions: prev.sessions.map((s) => (s.session_id === updated.session_id ? updated : s)),
          }
        : prev,
    )
  }

  if (state.status === 'loading') return <p>Loading</p>
  if (state.status === 'error') return <p>Could not load sessions: {state.message}</p>
  if (state.sessions.length === 0) return <p>No sessions yet</p>

  return (
    <ul className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
      {state.sessions.map((s) => {
        const selected = s.session_id === selectedId
        return (
          <li
            key={s.session_id}
            className={`relative flex flex-col gap-3 rounded-md border-2 px-4 py-4 has-[button:focus-visible]:ring-2 has-[button:focus-visible]:ring-blue-400 ${selected ? 'border-gray-300 bg-blue-50' : 'border-gray-200 bg-white'}`}
          >
            <button
              type="button"
              onClick={() => onSelect(s.session_id)}
              aria-pressed={selected}
              aria-label={`Show ${s.label ?? s.session_id.substring(0, 8)}`}
              className="absolute inset-0 z-5 cursor-pointer rounded-md outline-none"
            />
            <Field label="Session">
              <LabelInput session={s} onSaved={replaceSession} />
            </Field>

            <Field label="Reading Counts">
              <span className="mt-1 flex items-start gap-1">
                <Pill tooltip="Motion Readings" className="bg-green-400">
                  {numberFormatter.format(s.motion_count)}
                </Pill>
                <Pill tooltip="Location Readings" className="bg-blue-400">
                  {numberFormatter.format(s.location_count)}
                </Pill>
                <Pill tooltip="Other Readings" className="bg-orange-400">
                  {numberFormatter.format(s.other_count)}
                </Pill>
              </span>
            </Field>

            <Field label="Time Range">
              {new Date(s.first_reading).toLocaleString('nb-NO', dateOptions)}
              {' → '}
              {new Date(s.last_reading).toLocaleString('nb-NO', { timeStyle: 'short' })}
            </Field>
          </li>
        )
      })}
    </ul>
  )
}
