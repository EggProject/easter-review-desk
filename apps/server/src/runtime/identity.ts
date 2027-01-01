import { config, isExtensionOrigin, apiPrefix, submissionPath } from "../settings.ts"
import { authorize, type Identity, protectedMcp } from "@easter-review-desk/identity/identity"
import { transfers } from "@easter-review-desk/hyper-transport/mcp/media/transfers"
import { register } from "@easter-review-desk/hyper-transport/mcp/registration/register"
import type { CommittedEvent, LiveEvents } from "@easter-review-desk/event-delivery/live"
import { Effect } from "effect"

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
    const result = yield* Effect.uninterruptible(Effect.promise(() => route(request, path, submit)))
    if (typeof result !== "function") return result
    // Signal cancellation immediately, then wait for the checked-out
    // connection and the publication permit before the request can close.
    return yield* Effect.callback<Response>((resume, signal) => {
      const settled = result((write) => Effect.runPromise(commitPreferences(
        Effect.promise(write),
        (user): Effect.Effect<CommittedEvent | null> => Effect.succeed(user === null ? null : { kind: "preferences" }),
      ), { signal })).then(
        (response) => { resume(Effect.succeed(response)) },
        () => { resume(Effect.succeed(new Response(null, { status: 500, headers: { "cache-control": "no-store" } }))) },
      )
      return Effect.promise(() => settled)
    })
  })
}
