import { useMemo } from 'react'

import { fetchTrack, fetchTramTracks, type Track } from '../../api'
import { useFetch, type FetchState } from '../../hooks/useFetch'
import Pill from '../Pill'
import { snapToTracks } from './snap'
import { snapping } from './style'
import TrackMap from './TrackMap'

export default function TrackView({ sessionId }: { sessionId: string | null }) {
  const [state] = useFetch(
    async (signal) => (sessionId ? fetchTrack(sessionId, signal) : undefined),
    [sessionId],
  )
  const [tramTracks] = useFetch(fetchTramTracks, [])

  const track = state.status === 'ok' ? state.data : undefined
  const tracks = tramTracks.status === 'ok' ? tramTracks.data : undefined
  const snapped = useMemo(
    () =>
      snapping.enabled && track && tracks
        ? { ...track, segments: snapToTracks(track.segments, tracks, snapping) }
        : track,
    [track, tracks],
  )

  const notice = sessionId ? getNotice(state) : null

  return (
    <div className="relative size-full">
      <TrackMap track={snapped} />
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
