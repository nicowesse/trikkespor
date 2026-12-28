import { useEffect, useState, type ReactNode } from 'react'
import { type Track, fetchTrack } from './api'
import { twMerge } from 'tailwind-merge'
import TrackMap from './TrackMap'

function Box({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={twMerge(
        'flex h-120 w-full items-center justify-center overflow-hidden rounded-xl border-2 border-gray-200 text-center text-neutral-800',
        className,
      )}
    >
      {children}
    </div>
  )
}

type State =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ok'; track: Track }

type Props = {
  sessionId: string
}

export default function TrackView({ sessionId }: Props) {
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    const controller = new AbortController()

    fetchTrack(sessionId, controller.signal)
      .then((track) => setState({ status: 'ok', track }))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setState({ status: 'error', message: err instanceof Error ? err.message : String(err) })
      })

    return () => controller.abort()
  }, [sessionId])

  if (state.status === 'loading')
    return (
      <Box>
        <p className="text-xl opacity-50">Loading…</p>
      </Box>
    )
  if (state.status === 'error')
    return (
      <Box className="h-30 border-red-200 bg-red-100">
        <p>Error: {state.message}</p>
      </Box>
    )
  if (state.track.segments.length === 0)
    return (
      <Box className="h-30 border-orange-200 bg-orange-100">
        <p>No GPS data for this session. Choose another session.</p>
      </Box>
    )

  return (
    <Box>
      <TrackMap track={state.track} />
    </Box>
  )
}
