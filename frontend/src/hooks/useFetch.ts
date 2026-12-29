import { useEffect, useState, type DependencyList } from 'react'

export type FetchState<T> =
  { status: 'loading' } | { status: 'error'; error: Error } | { status: 'ok'; data: T }

export function useFetch<T>(load: (signal: AbortSignal) => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<FetchState<T>>({ status: 'loading' })
  const [loadedDeps, setLoadedDeps] = useState(deps)

  if (deps.some((dep, i) => !Object.is(dep, loadedDeps[i]))) {
    setLoadedDeps(deps)
    setState({ status: 'loading' })
  }

  useEffect(() => {
    const controller = new AbortController()

    load(controller.signal)
      .then((data) => setState({ status: 'ok', data }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setState({ status: 'error', error: err instanceof Error ? err : new Error(String(err)) })
      })

    return () => controller.abort()

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  function update(change: (data: T) => T) {
    setState((prev) => (prev.status === 'ok' ? { status: 'ok', data: change(prev.data) } : prev))
  }

  return [state, update] as const
}
