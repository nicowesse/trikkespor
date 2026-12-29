import { fetchComfort, type Comfort } from '../../api'
import { useFetch } from '../../hooks/useFetch'

const rateFormatter = new Intl.NumberFormat('en', { maximumFractionDigits: 1 })

type Props = {
  sessionId: string
  comfort: Comfort | null
}

export default function ComfortScore({ sessionId, comfort }: Props) {
  return comfort ? <Score comfort={comfort} /> : <CalculatedScore sessionId={sessionId} />
}

function CalculatedScore({ sessionId }: { sessionId: string }) {
  const [state] = useFetch((signal) => fetchComfort(sessionId, signal), [sessionId])

  if (state.status === 'loading') return <span className="text-xs opacity-50">Calculating…</span>
  if (state.status === 'error') return <span className="text-xs">Could not load comfort</span>

  return <Score comfort={state.data} />
}

function Score({ comfort: { hard_jolts, per_10_min } }: { comfort: Comfort }) {
  if (per_10_min === null) return <span className="text-xs">No motion data</span>

  return (
    <span className="text-xs">
      {hard_jolts} hard {hard_jolts === 1 ? 'jolt' : 'jolts'} · {rateFormatter.format(per_10_min)}{' '}
      per 10 min
    </span>
  )
}
