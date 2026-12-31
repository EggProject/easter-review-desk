import { connect } from "@easter-review-desk/test-fixtures/server/mcp/integration/http"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { beforeAll, expect, it } from "@effect/vitest"
import { Effect, Predicate } from "effect"
import { pair, golden } from "@easter-review-desk/test-fixtures/test-fixtures"
import { expected, pictures } from "@easter-review-desk/test-fixtures/browser/assembled-mcp/pictures"
import { instant, note, stimuli } from "../tools/follow/stimuli.ts"
import { afterSend, call, check, follow, send } from "./calls.ts"
import { start } from "./runtime.ts"
import { body } from "@easter-review-desk/test-fixtures/server/mcp/integration/wire"
import { bundleEntries } from "./bundle.ts"

let server: URL
beforeAll(() => Effect.gen(function* () {
  server = (yield* bundleEntries(yield* tempFolder)).server
}))

it.live("compares the complete task and ordinary decision with independently rendered crop bytes", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { address, advance, settle } = yield* start(folder, 0, server)
    yield* Effect.promise(() => connect(address, "worker-27", async (rpc) => {
      const id = await send(rpc, settle, { upload: await pictures(folder) }, 1, pair)
      const task = await follow(rpc, id, afterSend(0), golden.title)
      const fixture = stimuli(address, id)
      await advance(1)
      const { n, ...marker } = golden.marker
      expect(await fixture.mark(1, { kind: pair.kind, author: "user", ...marker })).toMatchObject({ n })
      await advance(2)
      const decision = { ...golden.decision, note }
      expect(await fixture.decide(2, "accepted-with-changes")).toMatchObject({ id: decision.decisionId, note })
      const frame = await rpc("tasks/get", { taskId: task.taskId })
      const result = body(frame)
      if (!Predicate.hasProperty(result, "result")) throw new Error(JSON.stringify(result))
      check(frame, { ...task, status: "completed", lastUpdatedAt: instant(2), result: await expected(address.origin, result.result, decision) })
      const get = await call(rpc, "review_get", { review_id: id })
      check(get, await expected(address.origin, body(get), decision, true))
    }))
  })))
