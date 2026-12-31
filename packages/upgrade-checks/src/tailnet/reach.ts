import { Context, Effect, Layer } from "effect"

// Whether an HTTPS address of the installation answers from this machine. Any answer below 500 counts:
// Tailscale Serve answers 502 when the node is up but the app behind it is not.
export class Reach extends Context.Service<Reach, {
  reachable(url: string): Effect.Effect<boolean>
}>()("@easter-review-desk/upgrade-checks/tailnet/Reach") {
  static readonly layer = Layer.succeed(Reach, Reach.of({
    reachable: (url) => Effect.tryPromise({
      try: (signal) => fetch(url, { redirect: "manual", signal }),
      catch: (cause) => cause,
    }).pipe(Effect.map((response) => response.status < 500), Effect.orElseSucceed(() => false)),
  }))
}
