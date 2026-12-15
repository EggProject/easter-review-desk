import { BunRuntime } from "@effect/platform-bun"
import { Effect } from "effect"
import { IntakeDelivery } from "../../src/reviews/intake/delivery.ts"
import { IntakeFolder } from "../../src/reviews/intake/save.ts"
import { webIntake } from "../reviews/intake/http.ts"
import { form, textItem, upload } from "../reviews/intake/requests.ts"
import { cartSubmission } from "./cart.ts"
import { openSubmissionHttp } from "./http.ts"
import { inSubmissionStore } from "./store.ts"

BunRuntime.runMain(inSubmissionStore((folder) => Effect.gen(function* () {
  yield* Effect.scoped(Effect.gen(function* () {
    const request = yield* webIntake
    yield* upload(request, form({
      ...textItem, sessionId: "s-w27", issueKey: "kosár árfelirat javítása",
    }), "cart item")
  }).pipe(Effect.provideService(IntakeFolder, folder), Effect.provideService(IntakeDelivery, {
    deliver: () => Effect.succeed("window"),
  })))
  const sample = yield* Effect.promise(cartSubmission)
  const { handler } = yield* openSubmissionHttp(folder)
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({
      hostname: "127.0.0.1", port: 0, idleTimeout: 0,
      fetch: (request) => new URL(request.url).pathname === "/probe/cart"
        ? Response.json(sample)
        : handler(request),
    })),
    (running) => Effect.promise(() => running.stop(true)),
  )
  yield* Effect.sync(() => { console.log(JSON.stringify({ url: server.url.origin })) })
  return yield* Effect.never
})))
