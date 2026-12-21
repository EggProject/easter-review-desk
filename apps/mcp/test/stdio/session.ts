import { Effect } from "effect"

// Keep the process callback alive until the test scope releases its RPC client.
export const openSession = <A>(start: (use: (client: A) => Promise<void>) => Promise<void>) =>
  Effect.acquireRelease(
    Effect.promise(async () => {
      const ready = Promise.withResolvers<A>()
      const release = Promise.withResolvers<undefined>()
      const closed = start((client) => {
        ready.resolve(client)
        return release.promise
      })
      void closed.catch(ready.reject)
      return { client: await ready.promise, release: release.resolve, closed }
    }),
    ({ release, closed }) => Effect.promise(() => {
      release(undefined)
      return closed
    }),
  ).pipe(Effect.map(({ client }) => client))
