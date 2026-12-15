import { BunRuntime } from "@effect/platform-bun"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { Effect } from "effect"
import { cartSubmission } from "../submissions/cart.ts"
import { openSessionHttp, openSessionStore } from "./http.ts"
import { seedReview } from "./reviews.ts"
import { announceWorker, openWorkerFolders, workers } from "./workers.ts"

BunRuntime.runMain(Effect.scoped(Effect.flatMap(tempFolder, (folder) =>
  openSessionStore(folder, Effect.gen(function* () {
    yield* openWorkerFolders
    const sample = yield* Effect.promise(cartSubmission)
    const { server } = yield* openSessionHttp(folder, async (request, address) => {
      const { pathname } = new URL(request.url)
      if (pathname === "/probe/cart") return Response.json(sample)
      if (pathname === "/probe/restart" && request.method === "POST") {
        await announceWorker(address, "worker-restarted", workers[0].folder)
        return new Response(null, { status: 204 })
      }
      return new Response(null, { status: 404 })
    })
    const reviews = yield* Effect.forEach(workers, ({ id, folder: cwd }) => Effect.gen(function* () {
      yield* Effect.promise(() => announceWorker(server.url, id, cwd))
      const { id: reviewId, sessionId, title } = yield* seedReview(folder, id)
      return { id: reviewId, sessionId, title }
    }))
    yield* Effect.sync(() => { console.log(JSON.stringify({ url: server.url.origin, reviews })) })
    return yield* Effect.never
  })))))
