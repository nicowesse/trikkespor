export type SessionSummary = {
  session_id: string
  first_reading: string
  last_reading: string
  motion_count: number
  location_count: number
  other_count: number
  label: string | null
}

export async function listSessions(signal?: AbortSignal): Promise<SessionSummary[]> {
  const res = await fetch('/api/sessions', { signal })

  if (!res.ok) throw new Error(`GET /api/sessions: ${res.status}`)

  const body: { sessions: SessionSummary[] } = await res.json()

  return body.sessions
}

export type Track = {
  session_id: string
  segments: Segment[]
}

export type Coordinate = [lon: number, lat: number]

export type Segment = {
  start_time: string
  end_time: string
  from: Coordinate
  to: Coordinate
  accel_rms: number | null
}

export async function fetchTrack(sessionId: string, signal?: AbortSignal): Promise<Track> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/track`, { signal })

  if (!res.ok) throw new Error(`GET /api/sessions/${sessionId}/track: ${res.status}`)

  const track: Track = await res.json()

  return track
}

export async function renameSession(
  sessionId: string,
  label: string | null,
): Promise<SessionSummary> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ label }),
  })

  if (!res.ok)
    throw new Error((await res.text()) || `PATCH /api/sessions/${sessionId}: ${res.status}`)

  return res.json()
}
