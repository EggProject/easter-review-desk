import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { cancelled, completed, working, workingPoll } from "./golden.ts"
import { startServer } from "./process.ts"
import { answer, correction, note, question, reply, stimuli, waiting } from "./stimuli.ts"
import { call, cancel, expectResult, poll, wire } from "./wire.ts"

// Two Bun starts and three stdio spawns per case took up to 6.5 s under CPU load (issue 227).
it.effect.each(["r-comment", "r-stop", "r-round"] as const)("%s preserves both task IDs and closure results across Bun and stdio restarts", (id) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { oldId, oldGolden, nextTask } = yield* Effect.scoped(Effect.gen(function* () {
      const address = yield* startServer(folder, id)
      const fixture = stimuli(address, id)
      return yield* Effect.promise(async () => {
        expect(await fixture.text(0)).toMatchObject({ reviewId: id, round: 1 })
        let handles: { oldId: string; oldGolden: object; nextTask: ReturnType<typeof working> } | undefined
        await wire(address, folder, "first", async (rpc) => {
          const first = working(await call(rpc, "review_follow", id), 0)
          const oldId = first.taskId
          const before = await fixture.snapshot(1)
          const oldGolden = id === "r-comment" ? completed(first, 1, answer(waiting([question])))
            : id === "r-stop" ? cancelled(first, 1)
            : completed(first, 2, answer(waiting()))
          if (id === "r-comment") {
            await fixture.comment(1, "user", question)
            expectResult(await poll(rpc, oldId), oldGolden)
            expect(await fixture.comment(2, "agent", reply)).toMatchObject({ author: "agent", text: reply })
          } else if (id === "r-stop") {
            await wire(address, folder, "canceller", async (other) => {
              expectResult(await cancel(other, oldId), { resultType: "complete", status: "cancelled" })
            })
            expect(await fixture.snapshot(2)).toStrictEqual(before)
            expectResult(await call(rpc, "review_get", id), { resultType: "complete", ...answer(waiting()) })
          } else {
            expect(await fixture.text(2, correction)).toMatchObject({ reviewId: id, round: 2, summary: correction })
            expect(await fixture.snapshot(2)).toMatchObject({ rounds: [{ n: 1 }, { n: 2, summary: correction }] })
            expectResult(await call(rpc, "review_get", id), { resultType: "complete", ...answer(waiting()) })
          }
          expectResult(await poll(rpc, oldId), oldGolden)
          await fixture.snapshot(3)
          const nextTask = working(await call(rpc, "review_follow", id), 3)
          expect(nextTask.taskId).not.toBe(oldId)
          expectResult(await poll(rpc, oldId), oldGolden)
          expectResult(await poll(rpc, nextTask.taskId), workingPoll(nextTask))
          handles = { oldId, oldGolden, nextTask }
        })
        if (handles === undefined) throw new Error("Missing task handles")
        return handles
      })
    }))

    const address = yield* startServer(folder)
    const fixture = stimuli(address, id)
    yield* Effect.promise(() => wire(address, folder, "after-restart", async (rpc) => {
      expectResult(await poll(rpc, oldId), oldGolden)
      expectResult(await poll(rpc, nextTask.taskId), workingPoll(nextTask))
      expect(await fixture.decide(4)).toMatchObject({ id: "D-0001", outcome: "accepted", optionId: "b", note })
      expectResult(await poll(rpc, nextTask.taskId), completed(nextTask, 4,
        answer({ decisionId: "D-0001", outcome: "accepted", optionId: "b", note, markers: [] })))
      expectResult(await poll(rpc, oldId), oldGolden)
    }))
  })), 12_000)
