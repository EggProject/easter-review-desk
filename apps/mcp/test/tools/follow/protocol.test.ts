import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { rows } from "../../../../server/test/tasks/database.ts"
import { cancelled, completed, working, workingPoll } from "./golden.ts"
import { startServer } from "./process.ts"
import { answer, question, stimuli, waiting } from "./stimuli.ts"
import { bundledWire, call, cancel, expectResult, extensions, meta, poll, result } from "./wire.ts"

it.effect("discovers Tasks, switches capability per request and polls a durable task immediately", () =>
  Effect.scoped(Effect.gen(function* () {
    const id = "r-protocol"
    const folder = yield* tempFolder
    const wire = yield* bundledWire
    const address = yield* startServer(folder, id)
    yield* Effect.promise(async () => {
      await stimuli(address, id).text(0)
      await wire(address, folder, "protocol", async (rpc) => {
        const discover = result(await rpc("server/discover", { _meta: meta() }))
        expect(discover).toHaveProperty("capabilities.extensions", extensions)
        const ordinary = await call(rpc, "review_get", id)
        expect(await call(rpc, "review_follow", id, false)).toStrictEqual({ ...ordinary, id: 3 })
        expect(rows(folder, "SELECT task_id FROM follow_task")).toStrictEqual([])
        const task = working(await call(rpc, "review_follow", id), 0)
        expectResult(await poll(rpc, task.taskId), workingPoll(task))
        expect(await call(rpc, "review_follow", id, false)).toStrictEqual({ ...ordinary, id: 6 })
        const required = { code: -32021, data: { requiredCapabilities: { extensions } } }
        expect(await poll(rpc, task.taskId, false)).toMatchObject({ error: required })
        expect(await cancel(rpc, task.taskId, false)).toMatchObject({ error: required })
        expect(await poll(rpc, "unknown")).toMatchObject({ error: { code: -32602, message: "unknown: ismeretlen feladat." } })
        expect(await cancel(rpc, "unknown")).toMatchObject({ error: { code: -32602, message: "unknown: ismeretlen feladat." } })
        expect(await rpc("tasks/get", { taskId: "", _meta: meta() })).toMatchObject({ error: { code: -32602 } })
        expectResult(await call(rpc, "review_follow", "r-missing"), {
          resultType: "complete", content: [{ type: "text", text: "r-missing: ismeretlen tétel." }], isError: true,
        })
      })
    })
  })))

it.effect("returns one durable live task for concurrent follows", () =>
  Effect.scoped(Effect.gen(function* () {
    const id = "r-live"
    const folder = yield* tempFolder
    const wire = yield* bundledWire
    const address = yield* startServer(folder, id)
    yield* Effect.promise(async () => {
      await stimuli(address, id).text(0)
      const handles: string[] = []
      await Promise.all(["first", "second"].map((session) => wire(address, folder, session, async (rpc) => {
        handles.push(working(await call(rpc, "review_follow", id), 0).taskId)
      })))
      expect(handles).toHaveLength(2)
      expect(handles[1]).toBe(handles[0])
      expect(rows(folder, "SELECT task_id FROM follow_task WHERE status = 'working'")).toStrictEqual([{ task_id: handles[0] }])
    })
  })))

it.effect("acknowledges cancelling a completed and an already cancelled task without changing them", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const wire = yield* bundledWire
    const completedId = "r-settled-completed"
    const cancelledId = "r-settled-cancelled"
    const address = yield* startServer(folder, completedId, cancelledId)
    yield* Effect.promise(async () => {
      const done = stimuli(address, completedId)
      const stopped = stimuli(address, cancelledId)
      await done.text(0)
      await stopped.text(0)
      await wire(address, folder, "settled", async (rpc) => {
        const finished = working(await call(rpc, "review_follow", completedId), 0)
        const stoppedTask = working(await call(rpc, "review_follow", cancelledId), 0)
        await done.comment(1, "user", question)
        const finishedGolden = completed(finished, 1, answer(waiting([question])))
        expectResult(await poll(rpc, finished.taskId), finishedGolden)
        expectResult(await cancel(rpc, finished.taskId), { resultType: "complete", status: "completed" })
        expectResult(await poll(rpc, finished.taskId), finishedGolden)
        expectResult(await cancel(rpc, stoppedTask.taskId), { resultType: "complete", status: "cancelled" })
        const stoppedGolden = cancelled(stoppedTask, 1)
        expectResult(await poll(rpc, stoppedTask.taskId), stoppedGolden)
        expectResult(await cancel(rpc, stoppedTask.taskId), { resultType: "complete", status: "cancelled" })
        expectResult(await poll(rpc, stoppedTask.taskId), stoppedGolden)
      })
    })
  })))

it.effect("completes withdrawal and returns the withdrawn status immediately on a new follow", () =>
  Effect.scoped(Effect.gen(function* () {
    const id = "r-withdraw"
    const folder = yield* tempFolder
    const wire = yield* bundledWire
    const address = yield* startServer(folder, id)
    yield* Effect.promise(async () => {
      const fixture = stimuli(address, id)
      await fixture.text(0)
      await wire(address, folder, "withdraw", async (rpc) => {
        const task = working(await call(rpc, "review_follow", id), 0)
        await fixture.withdraw(1)
        expectResult(await poll(rpc, task.taskId), completed(task, 1, answer({ status: "superseded", comments: [] })))
        expectResult(await call(rpc, "review_follow", id), { resultType: "complete", ...answer({ status: "withdrawn" }) })
        expectResult(await call(rpc, "review_get", id), { resultType: "complete", ...answer({ ...waiting(), status: "superseded" }) })
      })
    })
  })))
