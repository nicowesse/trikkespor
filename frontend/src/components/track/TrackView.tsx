import { useMemo, useState } from 'react'

import { fetchTrack, fetchTramTracks, type Track } from '../../api'
import { useAnimatedValue } from '../../hooks/useAnimatedValue'
import { useFetch, type FetchState } from '../../hooks/useFetch'
import Pill from '../Pill'
import { slideDuration, snapping } from './config'
import { slideTrack, snapToTracks } from './snap'
import BaseMapToolbar, { type BaseMap } from './toolbar/BaseMapToolbar'
import MapToolbar, { type LineStyle, type WidthStyle } from './toolbar/MapToolbar'
import TrackMap from './TrackMap'

export default function TrackView({ sessionId }: { sessionId: string | null }) {
  const [lineStyle, setLineStyle] = useState<LineStyle>('acceleration')
  const [widthStyle, setWidthStyle] = useState<WidthStyle>('speed')
  const [isSnapped, setIsSnapped] = useState(snapping.enabled)
  const [showJolts, setShowJolts] = useState(true)
  const [showSpeeds, setShowSpeeds] = useState(false)
  const [baseMap, setBaseMap] = useState<BaseMap>('map')
  const [state] = useFetch(
    async (signal) => (sessionId ? fetchTrack(sessionId, signal) : undefined),
    [sessionId],
  )
  const [tramTracks] = useFetch(fetchTramTracks, [])

  const track = state.status === 'ok' ? state.data : undefined
  const tracks = tramTracks.status === 'ok' ? tramTracks.data : undefined
  const snapped = useMemo(
    () =>
      track && tracks
        ? { ...track, segments: snapToTracks(track.segments, tracks, snapping) }
        : track,
    [track, tracks],
  )

  const progress = useAnimatedValue(isSnapped ? 1 : 0, slideDuration)
  const shown = useMemo(
    () => (track && snapped ? slideTrack(track, snapped, progress) : undefined),
    [track, snapped, progress],
  )

  const notice = sessionId
    ? (getNotice(state) ??
      (tramTracks.status === 'error'
        ? { text: 'Could not load tram tracks, showing raw GPS', classes: 'bg-orange-200' }
        : null))
    : null

  return (
    <div className="relative size-full">
      <TrackMap
        track={shown}
        moving={progress > 0 && progress < 1}
        lineStyle={lineStyle}
        widthStyle={widthStyle}
        showJolts={showJolts}
        showSpeeds={showSpeeds}
        baseMap={baseMap}
      />
      <BaseMapToolbar baseMap={baseMap} onBaseMapChange={setBaseMap} />
      {track && (
        <MapToolbar
          lineStyle={lineStyle}
          onLineStyleChange={setLineStyle}
          widthStyle={widthStyle}
          onWidthStyleChange={setWidthStyle}
          snapped={isSnapped}
          onSnappedChange={setIsSnapped}
          showJolts={showJolts}
          onShowJoltsChange={setShowJolts}
          showSpeeds={showSpeeds}
          onShowSpeedsChange={setShowSpeeds}
        />
      )}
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
