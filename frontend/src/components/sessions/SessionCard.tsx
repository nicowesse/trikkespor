import type { SessionSummary } from '../../api'
import Field from '../Field'
import Pill from '../Pill'
import ComfortScore from './ComfortScore'
import LabelInput from './LabelInput'
import SessionActions from './SessionActions'

const dateOptions: Intl.DateTimeFormatOptions = {
  dateStyle: 'short',
  timeStyle: 'short',
}

const numberFormatter = new Intl.NumberFormat('nb-NO')

type Props = {
  session: SessionSummary
  hidden: boolean
  selected: boolean
  onSelect: (id: string | null) => void
  onChanged: (session: SessionSummary) => void
  onMoved: (session: SessionSummary) => void
  onDeleted: () => void
}

export default function SessionCard({
  session,
  hidden,
  selected,
  onSelect,
  onChanged,
  onMoved,
  onDeleted,
}: Props) {
  return (
    <li
      className={`group/card relative grid grid-cols-2 gap-3 rounded-md border bg-gray-50 px-4 py-4 transition-all duration-200 hover:bg-gray-100 has-[button:focus-visible]:ring-2 has-[button:focus-visible]:ring-blue-400 ${hidden ? 'opacity-100' : ''} ${selected ? 'border-gray-300' : 'border-transparent'}`}
    >
      <button
        type="button"
        onClick={() => onSelect(selected ? null : session.session_id)}
        aria-pressed={selected}
        aria-label={`Show ${session.label ?? session.session_id.substring(0, 8)}`}
        className="absolute inset-0 z-5 cursor-pointer rounded-md outline-none"
      />
      <Field label="Trip">
        <LabelInput session={session} onSaved={onChanged} />
      </Field>

      <Field label="Comfort">
        <ComfortScore sessionId={session.session_id} comfort={session.comfort} />
      </Field>

      <Field label="Reading Counts">
        <span className="mt-1 flex items-start gap-1">
          <Pill tooltip="Motion Readings" className="bg-green-400 text-[0.6rem]">
            {numberFormatter.format(session.motion_count)}
          </Pill>
          <Pill tooltip="Location Readings" className="bg-blue-400 text-[0.6rem]">
            {numberFormatter.format(session.location_count)}
          </Pill>
          <Pill tooltip="Other Readings" className="bg-orange-400 text-[0.6rem]">
            {numberFormatter.format(session.other_count)}
          </Pill>
        </span>
      </Field>

      <Field label="Time Range">
        <span className="block text-xs">
          {new Date(session.first_reading).toLocaleString('nb-NO', { dateStyle: 'long' })}
          <br />
          {new Date(session.first_reading).toLocaleString('nb-NO', { timeStyle: 'short' })}
          {' → '}
          {new Date(session.last_reading).toLocaleString('nb-NO', { timeStyle: 'short' })} (
          {formatDuration(new Date(session.first_reading), new Date(session.last_reading))})
        </span>
      </Field>
      <SessionActions session={session} hidden={hidden} onMoved={onMoved} onDeleted={onDeleted} />
    </li>
  )
}

function formatDuration(startDate: Date, endDate: Date): string {
  const diffInMs = Math.abs(endDate.getTime() - startDate.getTime())
  const totalMinutes = Math.floor(diffInMs / (1000 * 60))

  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60

  return `${hours}h ${minutes}m`
}
