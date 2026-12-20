import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { beforeAll, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { rows } from "../../../server/test/tasks/database.ts"
import { answer, correction, instant, note, question, reply, stimuli, waiting } from "../tools/follow/stimuli.ts"
import { bundleEntries } from "./bundle.ts"
import { afterSend, call, cancel, check, follow, message, poll, send } from "./calls.ts"
import { start, mcpCall } from "./runtime.ts"
import { withMcp } from "./wire.ts"

let entries: Effect.Success<ReturnType<typeof bundleEntries>>

beforeAll(() => Effect.gen(function* () {
  entries = yield* bundleEntries(yield* tempFolder)
}))

it.live.each(["r-comment", "r-stop", "r-round"])("%s preserves both follows across a production restart", (alias) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { id, old, next } = yield* Effect.scoped(Effect.gen(function* () {
      const { address, advance, settle } = yield* start(folder, 0, entries.server)
      let sent: { id: string; first: Awaited<ReturnType<typeof follow>> } | undefined
      yield* Effect.promise(() => mcpCall(address, folder, async (rpc) => {
        const id = await send(rpc, settle)
        const fixture = stimuli(address, id)
        const ref = { review_id: id }
        expect(await fixture.snapshot(0)).toMatchObject({ id, rounds: [{ n: 1 }] })
        check(await call(rpc, "review_get", ref), answer(waiting()))
        check(await call(rpc, "review_follow", ref, false), answer(waiting()))
        expect(rows(folder, "SELECT review_id, n FROM review_intake")).toStrictEqual([{ review_id: id, n: 1 }])
        const first = await follow(rpc, id, afterSend(0))
        sent = { id, first }
        const { taskId } = first
        for (const method of ["tasks/get", "tasks/cancel"]) {
          expect((await rpc(method, { taskId }, false)).raw).toMatchObject({ error: { code: -32021 } })
          await poll(rpc, first)
        }
        await advance(1)
        if (alias === "r-comment") await fixture.comment(1, "user", question)
        if (alias === "r-stop") {
          const before = await fixture.snapshot(1)
          await cancel(rpc, taskId)
          expect(await fixture.snapshot(1)).toStrictEqual(before)
        }
      }, entries.mcp))
      if (!sent) throw new Error("Missing first task")
      const { id, first } = sent
      const fixture = stimuli(address, id)
      const ref = { review_id: id }
      if (alias === "r-round") {
        yield* Effect.promise(() => mcpCall(address, folder, async (rpc) => {
          expect(await send(rpc, settle, { ...ref, summary: correction }, 2)).toBe(id)
          expect(await fixture.snapshot(1)).toMatchObject({ rounds: [{ n: 1 }, { n: 2, summary: correction }] })
        }, entries.mcp))
      }
      const result = answer(waiting(alias === "r-comment" ? [question] : []))
      const old = { ...first, lastUpdatedAt: instant(1), ...(alias === "r-stop"
        ? { status: "cancelled" } : { status: "completed", result }) }
      let next: typeof first | undefined
      yield* Effect.promise(() => withMcp(address, folder, "worker-27", async (rpc) => {
        await poll(rpc, old)
        check(await call(rpc, "review_get", ref), result)
        await cancel(rpc, old.taskId)
        await poll(rpc, old)
        await advance(2)
        if (alias === "r-comment") {
          check(await call(rpc, "review_annotate", { ...ref, comment: reply }), message("Megjegyzés mentve."))
          expect(await fixture.snapshot(2)).toMatchObject({
            comments: [{ author: "user", text: question }, { author: "agent", text: reply }],
          })
        }
        next = await follow(rpc, id, instant(2))
        expect(next.taskId).not.toBe(old.taskId)
        await poll(rpc, next)
        await poll(rpc, old)
      }, entries.mcp))
      if (!next) throw new Error("Missing next task")
      return { id, old, next }
    }))
    const { address, advance } = yield* start(folder, 2, entries.server)
    yield* Effect.promise(() => withMcp(address, folder, "reader", async (rpc) => {
      await poll(rpc, old)
      await poll(rpc, next)
      await advance(3)
      const decision = { outcome: "accepted", optionId: "b", note }
      expect(await stimuli(address, id).decide(3)).toMatchObject({ id: "D-0001", ...decision })
      expect(rows(folder, "SELECT n, decision_id FROM review_intake WHERE decision_id IS NOT NULL"))
        .toStrictEqual([{ n: alias === "r-round" ? 2 : 1, decision_id: "D-0001" }])
      expect(rows(folder, "SELECT n, outcome, note FROM review_round WHERE review_id = ? AND outcome IS NOT NULL", id))
        .toStrictEqual([{ n: alias === "r-round" ? 2 : 1, outcome: "accepted", note }])
      const result = answer({ decisionId: "D-0001", ...decision, markers: [] })
      await poll(rpc, { ...next, lastUpdatedAt: instant(3), status: "completed", result })
      check(await call(rpc, "review_get", { review_id: id }), result)
      await poll(rpc, old)
    }, entries.mcp))
  })))

it.live("r-live shares one durable working task between simultaneous callers", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { address, settle } = yield* start(folder, 0, entries.server)
    yield* Effect.promise(() => mcpCall(address, folder, async (rpc) => {
      const id = await send(rpc, settle)
      await withMcp(address, folder, "other", async (other) => {
        await other("server/discover")
        const [first, second] = await Promise.all([follow(rpc, id, afterSend(0)), follow(other, id, afterSend(0))])
        expect(second).toStrictEqual(first)
        expect(rows(folder, "SELECT task_id FROM follow_task WHERE status = 'working'")).toStrictEqual([{ task_id: first.taskId }])
      }, entries.mcp)
    }, entries.mcp))
  })))
