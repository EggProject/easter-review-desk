import { config, isExtensionOrigin, apiPrefix, submissionPath } from "../settings.ts"
import { authorize, type Identity, protectedMcp } from "@easter-review-desk/identity/identity"
import { transfers } from "@easter-review-desk/hyper-transport/mcp/media/transfers"
import { register } from "@easter-review-desk/hyper-transport/mcp/registration/register"
import type { CommittedEvent, LiveEvents } from "@easter-review-desk/event-delivery/live"
import { Effect, Predicate, Schedule } from "effect"

export type PreferencesCommit = LiveEvents["Service"]["commit"]

export function access(auth: Identity, secret: string, desk: string, html: string,
  dispatch: (request: Request) => Promise<Response>, now: () => number, commitPreferences: PreferencesCommit) {
  const files = transfers(config.mcp, desk, secret, now)
  const send = (init: RequestInit, path: string) => dispatch(new Request(new URL(path, desk), init))
  const mcp = protectedMcp(auth, desk, config, (server) => { register(server, Object.assign(send, { files }), desk, config.mcp.skillUri) })
  const route = authorize(auth, secret, desk, html, {
    apiPrefix, submissionPath, isExtensionOrigin, mcp,
    file: (request) => files.handle(request, dispatch),
  })
  return (request: Request, path: string, submit?: () => Promise<Response>) => Effect.gen(function* () {
    const result = yield* Effect.promise(() => route(request, path, submit))
    if (typeof result !== "function") return result
    // The adapter invokes this callback with a checked-out connection.
    // Retry a refused row lock only after releasing both the connection and the permit.
    return yield* Effect.tryPromise({
      try: (signal) => result((write) => Effect.runPromise(commitPreferences(
        Effect.promise(write),
        (user): Effect.Effect<CommittedEvent | null> => Effect.succeed(user === null ? null : { kind: "preferences" }),
      ), { signal })),
      catch: (cause) => cause,
    }).pipe(
      Effect.retry({
        while: (cause) => Predicate.hasProperty(cause, "code") && cause.code === "55P03",
        schedule: Schedule.exponential("10 millis"),
        times: 8,
      }),
      Effect.catch(() => Effect.succeed(new Response(null, { status: 500, headers: { "cache-control": "no-store" } }))),
    )
  })
}
