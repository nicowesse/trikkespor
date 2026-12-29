import { listSessions, type SessionSummary } from '../../api'
import { useFetch } from '../../hooks/useFetch'
import Field from '../Field'
import Pill from '../Pill'
import ComfortScore from './ComfortScore'
import LabelInput from './LabelInput'

const dateOptions: Intl.DateTimeFormatOptions = {
  dateStyle: 'short',
  timeStyle: 'short',
}

const numberFormatter = new Intl.NumberFormat('nb-NO')

type Props = {
  selectedId: string | null
  onSelect: (id: string | null) => void
}

export default function SessionList({ selectedId, onSelect }: Props) {
  const [state, update] = useFetch(listSessions, [])

  function replaceSession(updated: SessionSummary) {
    update((sessions) => sessions.map((s) => (s.session_id === updated.session_id ? updated : s)))
  }

  if (state.status === 'loading') return <p>Loading</p>
  if (state.status === 'error') return <p>Could not load sessions: {state.error.message}</p>
  if (state.data.length === 0) return <p>No sessions yet</p>

  return (
    <ul className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-1">
      {state.data.map((s) => {
        const selected = s.session_id === selectedId
        return (
          <li
            key={s.session_id}
            className={`relative grid grid-cols-2 gap-3 rounded-md border bg-gray-50 px-4 py-4 transition-all duration-200 hover:bg-gray-100 has-[button:focus-visible]:ring-2 has-[button:focus-visible]:ring-blue-400 ${selected ? 'border-gray-300' : 'border-transparent'}`}
          >
            <button
              type="button"
              onClick={() => onSelect(selected ? null : s.session_id)}
              aria-pressed={selected}
              aria-label={`Show ${s.label ?? s.session_id.substring(0, 8)}`}
              className="absolute inset-0 z-5 cursor-pointer rounded-md outline-none"
            />
            <Field label="Trip">
              <LabelInput session={s} onSaved={replaceSession} />
            </Field>

            <Field label="Comfort">
              <ComfortScore sessionId={s.session_id} comfort={s.comfort} />
            </Field>

            <Field label="Reading Counts">
              <span className="mt-1 flex items-start gap-1">
                <Pill tooltip="Motion Readings" className="bg-green-400 text-[0.6rem]">
                  {numberFormatter.format(s.motion_count)}
                </Pill>
                <Pill tooltip="Location Readings" className="bg-blue-400 text-[0.6rem]">
                  {numberFormatter.format(s.location_count)}
                </Pill>
                <Pill tooltip="Other Readings" className="bg-orange-400 text-[0.6rem]">
                  {numberFormatter.format(s.other_count)}
                </Pill>
              </span>
            </Field>

            <Field label="Time Range">
              <span className="text-xs">
                {new Date(s.first_reading).toLocaleString('nb-NO', dateOptions)}
                {' → '}
                {new Date(s.last_reading).toLocaleString('nb-NO', { timeStyle: 'short' })}(
                {formatDuration(new Date(s.first_reading), new Date(s.last_reading))})
              </span>
            </Field>
          </li>
        )
      })}
    </ul>
  )
}

function formatDuration(startDate: Date, endDate: Date): string {
  const diffInMs = Math.abs(endDate - startDate)
  const totalMinutes = Math.floor(diffInMs / (1000 * 60))

  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60

  return `${hours}h ${minutes}m`
}
