import { connect } from "@easter-review-desk/test-fixtures/server/mcp/integration/http"
import { join } from "node:path"
import { writeZip } from "@easter-review-desk/test-fixtures/server/uploads/archive/zip-writer"
import { member } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import samples from "../../../../../packages/contract/test/mcp/tools.json" with { type: "json" }
import { openSession } from "../session.ts"
import { SqlClient } from "effect/sql"
import { services } from "../../../src/runtime/services.ts"
import { storeLayer } from "@easter-review-desk/storage/storage"
import { testDatabase } from "../../runtime/postgres.ts"
import { snapshot } from "../../reviews/batch/snapshot.ts"
import { tools } from "@easter-review-desk/mcp-contract/mcp-contract"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { beforeAll, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { openSubmissionStore } from "../../submissions/store.ts"
import { rows } from "../../tasks/database.ts"
import { reply, stimuli } from "../tools/follow/stimuli.ts"
import { savedTargets, seedSubmissions, targets } from "../tools/submissions/seed.ts"
import { bundleEntries } from "./bundle.ts"
import { afterSend, call, check, message, send } from "./calls.ts"
import { start, startTransient } from "./runtime.ts"
import { body, type Rpc } from "@easter-review-desk/test-fixtures/server/mcp/integration/wire"

let entries: Effect.Success<ReturnType<typeof bundleEntries>>

beforeAll(() => Effect.gen(function* () {
  entries = yield* bundleEntries(yield* tempFolder)
}))

const invalid = (rpc: Rpc, folder: string, review_id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const version = Effect.gen(function* () {
      return {
        reviews: yield* snapshot(folder),
        submissions: yield* sql`SELECT xmin::text, * FROM submission ORDER BY id`,
        tasks: yield* sql`SELECT xmin::text, * FROM follow_task ORDER BY task_id`,
      }
    })
    const before = yield* version
    const error = Effect.fnUntraced(function* (name: string, args: object, reason: RegExp | string) {
      const frame = yield* Effect.promise(() => call(rpc, name, args))
      if (typeof reason === "string") {
        const sample = samples.errors.find((item) => item.source === reason && item.tool === name)
        if (!sample) throw new Error(`Missing ${name} error sample for ${reason}`)
        check(frame, sample.response)
      } else {
        const text: unknown = expect.stringMatching(reason)
        expect(body(frame)).toMatchObject({ isError: true, content: [{ type: "text", text }] })
      }
      expect(yield* version, name).toEqual(before)
    })
    yield* error("review_send", { kind: "single", title: "Kosár", question: "Mehet?", upload: "unknown" }, /Invalid upload reference/)
    yield* error("review_get", { review_id: "r-missing" }, "flow-192")
    yield* error("review_follow", { review_id: "r-missing" }, "flow-152")
    yield* error("review_annotate", { review_id: "r-missing", comment: reply }, /r-missing: ismeretlen tétel/)
    yield* error("review_withdraw", { review_id, reason: "" }, /reason[\s\S]*length of at least 1/)
    yield* error("decisions_search", { period: { from: "2026-02-31T12:00:00Z" } }, /period\.from:/)
    for (const [name, field] of [["submissions_list", "session_id"]] as const) {
      expect((yield* Effect.promise(() => call(rpc, name, { [field]: 42 }))).raw).toMatchObject({
        error: { code: -32602, message: `Invalid ${name} argument: ${field}` },
      })
      expect(yield* version).toEqual(before)
    }
    yield* error("submission_assign", { submission_id: "sub-a", session_id: "", issue: "" }, "tools-149")
    yield* error("submission_assign", { submission_id: "sub-missing", ...targets }, /^sub-missing: a beküldés nem található\.$/)
  }).pipe(Effect.provide(services(folder, storeLayer(folder, testDatabase(folder)))))

it.live.each([true, false])("saves the round-one passage and withdrawal reason (include comment: %s)", (includeComment) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { address, settle } = yield* startTransient(folder, 0, entries.server)
    expect(yield* Effect.promise(() => rows(folder, "SELECT id FROM apikey"))).toStrictEqual([])
    const rpc = yield* openSession<Rpc>((use) => connect(address, "worker-27", use))
    const reviewId = yield* Effect.promise(() => send(rpc, settle))
    const passage = { side: "before", quote: "Kosár" }
    const marker = { n: 1, note: "Röviden.", passage }
    const annotation = yield* Effect.promise(() => call(rpc, "review_annotate", {
      review_id: reviewId, markers: [marker], ...(includeComment ? { comment: reply } : {}),
    }))
    const saved = message("Jelölés mentve.")
    if (includeComment) saved.content.push(...message("Megjegyzés mentve.").content)
    check(annotation, saved)
    const annotated = yield* Effect.promise(() => stimuli(address, reviewId).snapshot(0))
    expect(annotated).toMatchObject({
      rounds: [{ n: 1 }],
      markers: [{ ...marker, author: "agent", passage: { ...passage, start: 0, end: 5 } }],
      comments: includeComment ? [{ author: "agent", text: reply }] : [],
    })

    const reason = "A terv megváltozott."
    const withdrawn = yield* Effect.promise(() => call(rpc, "review_withdraw", { review_id: reviewId, reason }))
    check(withdrawn, message("Tétel visszavonva."))
    const record = yield* Effect.promise(() => rows(folder,
      "SELECT status, withdrawal_reason FROM review_lifecycle WHERE review_id = $1", reviewId))
    expect(record).toStrictEqual([{ status: "superseded", withdrawal_reason: reason }])
  })))

it.live("repeats and replaces assignment and rejects invalid calls without writes", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* openSubmissionStore(folder, seedSubmissions(folder, false))
    const { address, settle } = yield* start(folder, 0, entries.server)
    let id = ""
    yield* Effect.promise(() => connect(address, "worker-27", async (rpc) => {
      id = await send(rpc, settle)
    }))
    const rpc = yield* openSession<Rpc>((use) => connect(address, "other", use))
    const list = async (args: object) => Schema.decodeUnknownSync(tools.submissions_list.result)(
      body(await call(rpc, "submissions_list", args)),
    ).structuredContent.submissions
    const assign = async (args: object) => {
      check(await call(rpc, "submission_assign", { submission_id: "sub-a", ...args }), message("Hozzárendelve."))
    }
    yield* Effect.promise(async () => {
      const [first] = await list({})
      expect(first).toMatchObject({ id: "sub-a", pageTitle: "Kosár" })
      expect(first).not.toHaveProperty("sessionId")
      expect(first).not.toHaveProperty("issueKey")
      for (let attempt = 0; attempt < 2; attempt++) {
        await assign(targets)
        expect(await list(targets)).toMatchObject([{ id: "sub-a", ...savedTargets }])
      }
    })
    yield* invalid(rpc, folder, id)
    yield* Effect.promise(async () => {
      expect(await list(targets)).toMatchObject([{ id: "sub-a", ...savedTargets }])
      await assign({ issue: "SHOP-102" })
      const replaced = await list({ issue: "SHOP-102" })
      expect(replaced).toMatchObject([{ id: "sub-a", issueKey: "SHOP-102" }])
      expect(replaced[0]).not.toHaveProperty("sessionId")
      expect(await list(targets)).toStrictEqual([])
      expect(await list({ issue: "SHOP-999" })).toStrictEqual([])
    })
  })))

it.live("finds the saved decision from another session and excludes the other outcome", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { address, settle } = yield* start(folder, 0, entries.server)
    for (const outcome of ["accepted", "accepted-with-changes"] as const) {
      yield* Effect.promise(() => connect(address, "worker-27", async (rpc) => {
        const id = await send(rpc, settle, { issue: outcome === "accepted" ? "SHOP-101" : "SHOP-102" })
        expect(await stimuli(address, id).decide(0, outcome)).toMatchObject({ outcome })
      }))
    }
    yield* Effect.promise(() => connect(address, "other", async (rpc) => {
      check(await call(rpc, "decisions_search", { outcome: "accepted" }), { content: [], structuredContent: { decisions: [{
        id: "D-0001", outcome: "accepted", optionLabel: "B", note: "Most jó.", reviewTitle: "Kosár gomb", at: afterSend(0),
      }] } })
      check(await call(rpc, "decisions_search", { outcome: "rejected" }), { content: [], structuredContent: { decisions: [] } })
    }))
  })))

it.live("saves a new whole-element HTML mark through review_send with a unit area", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { address, settle } = yield* start(folder, 0, entries.server)
    const archive = join(folder, "page.zip")
    const html = new TextEncoder().encode('<!doctype html><button id="action">Continue</button>')
    yield* writeZip(archive, [member("index.html", html)])
    const review = {
      kind: "html", title: "Whole element", question: "Mozog a gomb?", upload: archive,
      html: { flavor: "mockup", widths: [390], panes: [{ id: "a", label: "Before", folder: ".", entry: "index.html" }] },
      markers: [{ n: 1, note: "Az egész elem.", sideId: "a", width: 390, anchor: { selector: "#action" } }],
    }
    let id = ""
    yield* Effect.promise(() => connect(address, "worker-27", async (rpc) => {
      const frame = await settle(call(rpc, "review_send", review))
      const result = Schema.decodeUnknownSync(Schema.Struct({
        structuredContent: Schema.Struct({ id: Schema.NonEmptyString }),
      }))(body(frame))
      id = result.structuredContent.id
    }))
    expect(yield* Effect.promise(() => stimuli(address, id).snapshot(0))).toMatchObject({
      id, kind: "html",
      markers: [{ n: 1, x: 0, y: 0, w: 1, h: 1, anchor: { selector: "#action" } }],
    })
  })))
