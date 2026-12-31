import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { rows } from "../../../tasks/database.ts"
import { completed, working } from "./golden.ts"
import { startServer } from "./process.ts"
import { imageBlob, answer, correction, note, question, reply, stimuli, waiting } from "./stimuli.ts"
import { call, expectResult, meta, poll, result, wire } from "./wire.ts"

it.effect("repeats an undelivered owner comment from a fresh HTTP connection without recording delivery", () =>
  Effect.scoped(Effect.gen(function* () {
    const id = "r-waiting-comment"
    const folder = yield* tempFolder
    const address = yield* startServer(folder, id)
    yield* Effect.promise(async () => {
      const fixture = stimuli(address, id)
      await fixture.text(0)
      await fixture.comment(1, "user", question)
      const before = await fixture.snapshot(2)
      await wire(address, folder, "first", async (rpc) => {
        expectResult(await call(rpc, "review_follow", id), { resultType: "complete", ...answer(waiting([question])) })
        expect(await rows(folder, "SELECT task_id FROM follow_task")).toStrictEqual([])
      })
      await fixture.snapshot(3)
      await wire(address, folder, "retry", async (rpc) => {
        expectResult(await call(rpc, "review_follow", id), { resultType: "complete", ...answer(waiting([question])) })
        expect(result(await rpc("tools/list", { _meta: meta() }))).toHaveProperty("tools", [
          expect.objectContaining({ name: "review_get" }),
          expect.objectContaining({ name: "review_follow" }),
        ])
      })
      expect(await fixture.snapshot(3)).toStrictEqual(before)
      expect(await rows(folder, "SELECT task_id FROM follow_task")).toStrictEqual([])
    })
  })))

it.effect.each(["comment", "mark", "round"] as const)("renews following after the agent %s route", (action) =>
  Effect.scoped(Effect.gen(function* () {
    const id = `r-agent-${action}`
    const folder = yield* tempFolder
    const address = yield* startServer(folder, id)
    const fixture = stimuli(address, id)
    if (action === "mark") {
      const picture = yield* imageBlob
      yield* Effect.promise(() => fixture.image(0, picture))
    } else yield* Effect.promise(() => fixture.text(0))
    yield* Effect.promise(async () => {
      const message = action === "mark" ? "Melyik gombot nézzem?" : action === "round" ? "Kérlek, igazítsd a gombot." : question
      await fixture.comment(1, "user", message)
      if (action === "comment") await fixture.comment(2, "agent", reply)
      if (action === "mark") expect(await fixture.mark(2, {
        kind: "single", author: "agent", sideId: "a", width: 390, x: 0.1, y: 0.2, w: 0.3, h: 0.4,
        note: "A Kosárba gombot nézd.",
      })).toMatchObject({ n: 1 })
      if (action === "round") expect(await fixture.text(2, correction)).toMatchObject({ reviewId: id, round: 2, summary: correction })
      await fixture.snapshot(3)
      await wire(address, folder, "renewal", async (rpc) => {
        const task = working(await call(rpc, "review_follow", id), 3)
        if (action === "round") {
          expect(await fixture.decide(4)).toMatchObject({ id: "D-0001", outcome: "accepted", note })
          expectResult(await poll(rpc, task.taskId), completed(task, 4,
            answer({ decisionId: "D-0001", outcome: "accepted", optionId: "b", note, markers: [] })))
        }
      })
    })
  })))

it.effect("returns the same saved option decision immediately on both follows", () =>
  Effect.scoped(Effect.gen(function* () {
    const id = "r-decided"
    const folder = yield* tempFolder
    const address = yield* startServer(folder, id)
    yield* Effect.promise(async () => {
      const fixture = stimuli(address, id)
      await fixture.text(0)
      await fixture.comment(1, "user", question)
      await fixture.comment(2, "agent", reply)
      await fixture.decide(3)
      await wire(address, folder, "decided", async (rpc) => {
        for (const minute of [4, 5]) {
          await fixture.snapshot(minute)
          expectResult(await call(rpc, "review_follow", id), { resultType: "complete",
            ...answer({ decisionId: "D-0001", outcome: "accepted", optionId: "b", note, markers: [] }) })
        }
      })
      expect(await rows(folder, "SELECT task_id FROM follow_task")).toStrictEqual([])
    })
  })))
