import { BunRuntime } from "@effect/platform-bun"
import { SessionIdentity } from "@easter-review-desk-mcp/contract/http/sessions/group"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { Effect, Schema } from "effect"
import { cartSubmission } from "../submissions/cart.ts"
import { openSessionHttp, openSessionStore } from "./http.ts"
import { seedReview } from "./reviews.ts"
import { openWorkers } from "./workers.ts"

const decode = Schema.decodeUnknownSync(Schema.fromJsonString(SessionIdentity))

BunRuntime.runMain(Effect.scoped(Effect.flatMap(tempFolder, (folder) =>
  openSessionStore(folder, Effect.gen(function* () {
    const { workers, announceWorker } = yield* openWorkers
    const sample = yield* Effect.promise(cartSubmission)
    const { server, announcements, reviews: reviewHttp } = yield* openSessionHttp(folder, async (request, address) => {
      const { pathname } = new URL(request.url)
      if (pathname === "/probe/cart") return Response.json(sample)
      if (pathname === "/probe/restart" && request.method === "POST") {
        await announceWorker(address, "worker-restarted", workers[0].cwd)
        return new Response(null, { status: 204 })
      }
      return new Response(null, { status: 404 })
    })
    const reviews = yield* Effect.forEach(workers, ({ id, cwd }, index) => Effect.gen(function* () {
      yield* Effect.promise(() => announceWorker(server.url, id, cwd))
      const announced = decode(announcements[index])
      if (announced.id !== id) return yield* Effect.die(`Unexpected session ID: ${announced.id}`)
      return yield* seedReview(reviewHttp, announced.id)
    }))
    yield* Effect.sync(() => { console.log(JSON.stringify({ url: server.url.origin, reviews, announcements })) })
    return yield* Effect.never
  })))))
