import { useEffect, useRef, useState } from 'react'

const easeInOut = (t: number) => t * t * (3 - 2 * t)

export function useAnimatedValue(target: number, duration: number): number {
  const [value, setValue] = useState(target)
  const latest = useRef(target)

  useEffect(() => {
    const from = latest.current
    if (from === target) return

    const instant = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()

    let frame = requestAnimationFrame(function step(now) {
      const t = instant ? 1 : Math.min(1, Math.max(0, (now - start) / duration))
      latest.current = t === 1 ? target : from + (target - from) * easeInOut(t)
      setValue(latest.current)
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [target, duration])

  return value
}
