import { BunRuntime } from "@effect/platform-bun"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { readSubmission } from "../../src/submissions/read.ts"
import { cartSubmission } from "./cart.ts"
import { openSubmissionHttp } from "./http.ts"
import { inSubmissionStore } from "./store.ts"

BunRuntime.runMain(inSubmissionStore((folder) => Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const sample = yield* Effect.promise(cartSubmission)
  const web = yield* openSubmissionHttp(folder, async (request) => {
    const url = new URL(request.url)
    if (url.pathname === "/probe/cart") return Response.json(sample)
    const id = url.searchParams.get("id")
    if (url.pathname === "/probe/submission" && id !== null) {
      const saved = await Effect.runPromise(readSubmission(id).pipe(Effect.provideService(SqlClient.SqlClient, sql)))
      if (saved !== undefined) return Response.json(saved)
    }
    return new Response(null, { status: 404 })
  })
  yield* Effect.sync(() => { console.log(JSON.stringify({ url: web.url })) })
  return yield* Effect.never
})))
