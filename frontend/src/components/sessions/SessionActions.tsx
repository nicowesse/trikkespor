import { useState } from 'react'
import { twMerge } from 'tailwind-merge'

import { deleteSession, updateSession, type SessionSummary } from '../../api'

const numberFormatter = new Intl.NumberFormat('nb-NO')
const buttonClasses =
  'cursor-pointer rounded border border-gray-300 bg-white px-2 py-1 text-xs hover:bg-gray-100 disabled:opacity-50 transition-color duration-200'

type Props = {
  session: SessionSummary
  hidden: boolean
  onMoved: (session: SessionSummary) => void
  onDeleted: () => void
}

export default function SessionActions({ session, hidden, onMoved, onDeleted }: Props) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  const setHidden = (value: boolean) =>
    run(async () => onMoved(await updateSession(session.session_id, { hidden: value })))
  const remove = () => run(() => deleteSession(session.session_id).then(onDeleted))

  const message = error && (
    <p role="alert" className="text-xs text-red-700">
      {error}
    </p>
  )

  if (!hidden) {
    return (
      <div className="absolute top-2 right-2 z-10 flex flex-col items-end gap-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => void setHidden(true)}
          className={twMerge(
            buttonClasses,
            'p-0.5 px-1.5 text-[0.7rem] opacity-0 transition-opacity group-hover/card:opacity-100 focus-visible:opacity-100',
          )}
        >
          Hide
        </button>
        {message}
      </div>
    )
  }

  const readings = session.motion_count + session.location_count + session.other_count

  return (
    <div className="relative z-10 col-span-2 flex flex-wrap items-center gap-2 border-t border-gray-200 pt-4">
      {confirming ? (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => void remove()}
            className={twMerge(
              buttonClasses,
              'border-transparent bg-red-700 text-white hover:bg-red-800',
            )}
          >
            {busy ? 'Deleting…' : 'Delete'}
          </button>

          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={() => setConfirming(false)}
            className={buttonClasses}
          >
            Cancel
          </button>

          <p className="w-full text-xs">
            Delete{' '}
            <em className="underline">{session.label ?? session.session_id.substring(0, 8)}</em> and
            its {numberFormatter.format(readings)} readings? This cannot be undone.
          </p>
        </>
      ) : (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => void setHidden(false)}
            className={buttonClasses}
          >
            Restore
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirming(true)}
            className={twMerge(
              buttonClasses,
              'border-transparent bg-red-700 text-white hover:bg-red-800',
            )}
          >
            Delete permanently
          </button>
        </>
      )}
      {message}
    </div>
  )
}
