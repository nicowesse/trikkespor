export type SessionSummary = {
  session_id: string
  first_reading: string
  last_reading: string
  motion_count: number
  location_count: number
  other_count: number
  label: string | null
  // null until fetchComfort has calculated it
  comfort: Comfort | null
}

export class HttpError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'HttpError'
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init)
  if (!res.ok) {
    const text = await res.text()
    throw new HttpError(res.status, text || `${init?.method ?? 'GET'} ${path}: ${res.status}`)
  }
  return res.json() as Promise<T>
}

export async function listSessions(signal?: AbortSignal): Promise<SessionSummary[]> {
  return request<{ sessions: SessionSummary[] }>('/api/sessions', { signal }).then(
    (b) => b.sessions,
  )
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
  roughness: number | null
  sideways_motion: number | null
  forwards_motion: number | null
  peak_force: number | null
  peak_jerk: number | null
  speed: number | null
}

export async function fetchTrack(sessionId: string, signal?: AbortSignal): Promise<Track> {
  return request(`/api/sessions/${encodeURIComponent(sessionId)}/track`, { signal })
}

export type Comfort = { hard_jolts: number; per_10_min: number | null }

export async function fetchComfort(sessionId: string, signal?: AbortSignal): Promise<Comfort> {
  return request(`/api/sessions/${encodeURIComponent(sessionId)}/comfort`, { signal })
}

export async function renameSession(
  sessionId: string,
  label: string | null,
): Promise<SessionSummary> {
  return request(`/api/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ label }),
  })
}

export function fetchHealth(signal?: AbortSignal): Promise<{ status: string }> {
  return request('/api/health', { signal })
}

export async function fetchTramTracks(signal?: AbortSignal): Promise<Coordinate[][]> {
  const { geometry } = await request<{ geometry: { coordinates: Coordinate[][] } }>(
    '/map/trams.geojson',
    { signal },
  )
  return geometry.coordinates
}
