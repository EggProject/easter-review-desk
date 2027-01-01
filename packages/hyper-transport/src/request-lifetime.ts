// The application owns the listener, so closing Hyper alone cannot
// wait for its requests or the response scopes passed to streams.
export function requestLifetime() {
  const stopping = new AbortController()
  const requests = new Set<Promise<Response>>()
  const streams = new Set<Promise<undefined>>()
  const trackStream = () => {
    const closed = Promise.withResolvers<undefined>()
    streams.add(closed.promise)
    return () => {
      streams.delete(closed.promise)
      closed.resolve(undefined)
    }
  }
  return {
    signal: stopping.signal,
    trackStream,
    async fetch(request: Request, dispatch: (request: Request) => Promise<Response>) {
      if (stopping.signal.aborted) return new Response(null, { status: 503 })
      const response = dispatch(request)
      requests.add(response)
      try {
        return await response
      } finally {
        requests.delete(response)
      }
    },
    async close() {
      stopping.abort()
      await Promise.allSettled(requests)
      await Promise.all(streams)
    },
  }
}
