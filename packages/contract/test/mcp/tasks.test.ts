import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Review } from "../../src/domain/review.ts"
import { HtmlOptionMark } from "../../src/mcp/markers.ts"
import { ReviewGetResult } from "../../src/mcp/review-get.ts"
import { TasksCancelResponse, TasksGetResponse, WorkingTask } from "../../src/mcp/tasks.ts"
import { tools } from "../../src/mcp/tools.ts"
import { shapeOf } from "./matrix.ts"
import { alter, mutationsOf, rejectsAt, roundTrip } from "./payload.ts"
import records from "./records.json" with { type: "json" }
import tasks from "./tasks.json" with { type: "json" }
import toolsGolden from "./tools.json" with { type: "json" }

function ordinary(name: string) {
  const sample = toolsGolden.cases.review_get.find((entry) => entry.name === name)
  if (sample === undefined) throw new Error(`Unknown review_get golden ${name}`)
  const result = roundTrip(ReviewGetResult, sample.response, name)
  return result
}

function completed(response: unknown, name: string) {
  const envelope = roundTrip(TasksGetResponse, response, name)
  if (envelope.result.status !== "completed") throw new Error(`${name} should be completed`)
  return envelope.result
}

it.effect("agrees with ordinary review_get for immediate and completed decisions and comments", () => Effect.sync(() => {
  const decision = ordinary("saved image decision")
  const comment = ordinary("waiting with an owner comment")
  for (const [name, response, ordinaryResult] of [
    ["immediate saved decision", tasks.decision, decision],
    ["immediate owner comment", tasks.comment, comment],
  ] as const) {
    const immediate = toolsGolden.cases.review_follow.find((entry) => entry.name === name)
    if (immediate === undefined) throw new Error(`Missing fixture ${name}`)
    expect(roundTrip(tools.review_follow.result, immediate.response, name)).toStrictEqual(ordinaryResult)
    expect(completed(response, name).result).toStrictEqual(ordinaryResult)
  }
  const image = completed(tasks.decision, "decision crop").result.content[0]
  const ordinaryImage = decision.content[0]
  if (image?.type !== "image" || ordinaryImage?.type !== "image") throw new Error("Missing crop bytes")
  const bytes = Buffer.from(records.crop.base64, "base64")
  expect(bytes.byteLength).toBeGreaterThan(0)
  expect(Buffer.from(image.data, "base64")).toStrictEqual(bytes)
  expect(Buffer.from(ordinaryImage.data, "base64")).toStrictEqual(bytes)
  if (!("markers" in decision.structuredContent)) throw new Error("Missing decision markers")
  expect(decision.structuredContent.markers[0]).toHaveProperty("cropPath", records.crop.path)
}))

it.effect("pins the raw cancelled poll and separate cancel acknowledgment", () => Effect.sync(() => {
  const live = roundTrip(WorkingTask, tasks.cancelledWorking, "working before cancellation")
  expect(roundTrip(TasksGetResponse, tasks.working, "working poll").result)
    .toStrictEqual({ ...live, resultType: "complete", _meta: tasks.cancelAck.result._meta })
  const response = roundTrip(TasksGetResponse, tasks.cancelled, "cancelled poll")
  expect(response.result.status).toBe("cancelled")
  expect([response.result.taskId, response.result.createdAt]).toStrictEqual([live.taskId, live.createdAt])
  expect(response.result).not.toHaveProperty("result")
  rejectsAt(TasksGetResponse, { ...tasks.cancelled, result: { ...tasks.cancelled.result, result: tasks.decision.result.result } },
    ["result", "result"], "cancelled poll with inner result")
  const ack = roundTrip(TasksCancelResponse, tasks.cancelAck, "cancel acknowledgment")
  expect(ack.result).toStrictEqual({
    resultType: "complete",
    status: "cancelled",
    _meta: { "io.modelcontextprotocol/serverInfo": { name: "review-desk", version: "0.0.0" } },
  })
  const completedAck = { ...tasks.cancelAck, result: { ...tasks.cancelAck.result, status: "completed" } }
  expect(roundTrip(TasksCancelResponse, completedAck, "completed cancel acknowledgment").result.status).toBe("completed")
  rejectsAt(TasksCancelResponse, { ...tasks.cancelAck, result: { ...tasks.cancelAck.result, status: "working" } },
    ["result", "status"], "working cancel acknowledgment")
  expect(ordinary("waiting with no owner reply")).toStrictEqual(
    roundTrip(ReviewGetResult, records.cancellationReadback, "cancelled review readback"),
  )
}))

it.effect("pins the withdrawal completion and four structuredContent error paths", () => Effect.sync(() => {
  const live = roundTrip(WorkingTask, tasks.withdrawalWorking, "working before withdrawal")
  const result = completed(tasks.withdrawal, "withdrawal")
  expect([result.taskId, result.createdAt]).toStrictEqual([live.taskId, live.createdAt])
  expect(result.result.structuredContent).toStrictEqual({ status: "superseded", comments: [] })
  for (const bad of tasks.invalidWithdrawal) {
    rejectsAt(TasksGetResponse, bad.response, bad.path, "malformed withdrawal")
  }
}))

it.effect("keeps the first task result after the replacement round completes", () => Effect.sync(() => {
  const sends = toolsGolden.cases.review_send
  const firstSend = sends.find((entry) => entry.name === "text without a file")
  const secondSend = sends.find((entry) => entry.name === "correction keeps the review ID")
  const firstTask = toolsGolden.cases.review_follow.find((entry) => entry.name === "working task")
  if (firstSend === undefined || secondSend === undefined || firstTask === undefined) throw new Error("Missing round fixtures")

  const first = roundTrip(WorkingTask, firstTask.response, "round one working")
  const firstIntake = roundTrip(tools.review_send.result, firstSend.response, "round one intake").structuredContent
  const firstRecord = roundTrip(Review, records.intake.first, "round one saved record")
  expect([firstIntake.id, firstIntake.round]).toStrictEqual([firstRecord.id, firstRecord.rounds[0]?.n])
  expect([firstIntake.id, firstIntake.round]).toStrictEqual(["r-round", 1])
  expect(first.statusMessage).toBe(firstRecord.title)

  const secondIntake = roundTrip(tools.review_send.result, secondSend.response, "round two intake").structuredContent
  const secondRecord = roundTrip(Review, records.intake.second, "round two saved record")
  expect([secondIntake.id, secondIntake.round]).toStrictEqual([secondRecord.id, secondRecord.rounds[1]?.n])
  expect([secondIntake.id, secondIntake.round]).toStrictEqual(["r-round", 2])

  const before = completed(tasks.roundFirst, "round one poll after replacement")
  expect(before.taskId).toBe(first.taskId)
  expect(before.result).toStrictEqual(ordinary("waiting with no owner reply"))
  expect(before.result.structuredContent).toStrictEqual({ status: "waiting-user", comments: [] })

  const second = roundTrip(WorkingTask, tasks.roundSecondWorking, "round two working")
  expect(second.taskId).not.toBe(first.taskId)
  const accepted = completed(tasks.roundSecond, "round two poll after owner decision")
  expect(accepted.taskId).toBe(second.taskId)
  expect(accepted.createdAt).toBe(second.createdAt)
  expect(accepted.result).toStrictEqual(ordinary("saved text decision"))
  expect(accepted.result.structuredContent).toMatchObject({ outcome: "accepted", note: "Most jó." })
  const after = completed(tasks.roundFirstAgain, "round one poll after round two decision")
  expect(after).toStrictEqual(before)
  expect(after.result.structuredContent).toStrictEqual({ status: "waiting-user", comments: [] })
}))

const optionRecord = Schema.Struct({ optionId: Schema.String, selector: Schema.String, markers: Schema.Array(HtmlOptionMark) })

it.effect("keeps both HTML readbacks on the second option sharing the selector", () => Effect.sync(() => {
  const first = roundTrip(optionRecord, records.annotate.firstOption, "first HTML option")
  const second = roundTrip(optionRecord, records.annotate.secondOption, "second HTML option")
  const mark = roundTrip(HtmlOptionMark, records.annotate.htmlMark, "HTML annotation")
  const saved = ordinary("saved HTML variant decision")
  const followed = completed(tasks.htmlOption, "HTML decision").result
  expect(followed).toStrictEqual(saved)
  if (!("markers" in followed.structuredContent)) throw new Error("Missing HTML decision")
  expect(followed.structuredContent.markers).toHaveLength(1)
  expect(followed.structuredContent.markers[0]).toMatchObject({
    optionId: second.optionId, note: mark.note, anchor: { selector: first.selector },
  })
  expect(second.selector).toBe(first.selector)
  expect(first.markers).toStrictEqual([])
  expect(second.markers).toStrictEqual([mark])
  rejectsAt(TasksGetResponse, alter(tasks.htmlOption, ["result", "result", "structuredContent", "markers", 0, "optionId"]),
    ["result", "result", "structuredContent", "markers", 0, "optionId"], "HTML readback without option")
}))

it.effect("reports malformed fields at the raw Tasks response paths", () => Effect.sync(() => {
  for (const [name, response] of [["working", tasks.working], ["completed", tasks.decision], ["cancelled", tasks.cancelled]] as const) {
    for (const { path, value } of mutationsOf(shapeOf("taskGet"), response, name)) {
      rejectsAt(TasksGetResponse, alter(response, path, value), path, name)
    }
  }
  for (const { path, value } of mutationsOf(shapeOf("taskCancel"), tasks.cancelAck, "cancel acknowledgment")) {
    rejectsAt(TasksCancelResponse, alter(tasks.cancelAck, path, value), path, "cancel acknowledgment")
  }
}))
