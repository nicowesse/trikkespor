import { fetchTrack } from '../../api'
import { useFetch } from '../../hooks/useFetch'
import Box from '../Box'
import TrackMap from './TrackMap'

type Props = {
  sessionId: string
}

export default function TrackView({ sessionId }: Props) {
  const [state] = useFetch((signal) => fetchTrack(sessionId, signal), [sessionId])

  if (state.status === 'loading')
    return (
      <Box>
        <p className="text-xl opacity-50">Loading…</p>
      </Box>
    )

  if (state.status === 'error')
    return (
      <Box className="h-30 border-red-200 bg-red-100">
        <p>Could not load track: {state.error.message}</p>
      </Box>
    )

  if (state.data.segments.length === 0)
    return (
      <Box className="h-30 border-orange-200 bg-orange-100">
        <p>No GPS data for this session. Choose another session.</p>
      </Box>
    )

  return (
    <Box>
      <TrackMap track={state.data} />
    </Box>
  )
}
