import { fetchTrack, type Track } from '../../api'
import { useFetch, type FetchState } from '../../hooks/useFetch'
import Pill from '../Pill'
import TrackMap from './TrackMap'

export default function TrackView({ sessionId }: { sessionId: string | null }) {
  const [state] = useFetch(
    async (signal) => (sessionId ? fetchTrack(sessionId, signal) : undefined),
    [sessionId],
  )
  const notice = sessionId ? getNotice(state) : null

  return (
    <div className="relative size-full">
      <TrackMap track={state.status === 'ok' ? state.data : undefined} />
      <div role="status" className="absolute top-4 left-1/2 z-10 -translate-x-1/2">
        {notice && (
          <Pill className={`px-4 py-2 text-sm shadow ${notice.classes}`}>{notice.text}</Pill>
        )}
      </div>
    </div>
  )
}

function getNotice(state: FetchState<Track | undefined>) {
  if (state.status === 'loading') return { text: 'Loading…', classes: 'bg-white' }
  if (state.status === 'error')
    return { text: `Could not load track: ${state.error.message}`, classes: 'bg-red-200' }
  if (state.data?.segments.length === 0)
    return { text: 'No GPS data for this session', classes: 'bg-orange-200' }
  return null
}
