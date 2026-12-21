import { openSession } from "../stdio/session.ts"
import { SqlClient } from "effect/sql"
import { snapshot } from "../../../server/test/reviews/batch/snapshot.ts"
import { join } from "node:path"
import { tools } from "@easter-review-desk/contract/mcp/tools"
import { tempFolder } from "@easter-review-desk/test-kit/effect/temp-folder"
import { beforeAll, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { openSubmissionStore } from "../../../server/test/submissions/store.ts"
import { rows } from "../../../server/test/tasks/database.ts"
import { reply, stimuli } from "../tools/follow/stimuli.ts"
import { savedTargets, seedSubmissions, targets } from "../tools/submissions/seed.ts"
import { bundleEntries } from "./bundle.ts"
import { afterSend, call, check, message, send } from "./calls.ts"
import { start, mcpCall } from "./runtime.ts"
import { body, withMcp, type Rpc } from "./wire.ts"

let entries: Effect.Success<ReturnType<typeof bundleEntries>>

beforeAll(() => Effect.gen(function* () {
  entries = yield* bundleEntries(yield* tempFolder)
}))

const invalid = (rpc: Rpc, folder: string, review_id: string) =>
  openSubmissionStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const version = Effect.gen(function* () {
      return { database: yield* sql`PRAGMA data_version`, media: (yield* snapshot(folder)).files }
    })
    const before = yield* version
    const error = Effect.fnUntraced(function* (name: string, args: object, reason: RegExp) {
      const text: unknown = expect.stringMatching(reason)
      expect(body(yield* Effect.promise(() => call(rpc, name, args)))).toMatchObject({
        isError: true, content: [{ type: "text", text }],
      })
      expect(yield* version, name).toEqual(before)
    })
    yield* error("review_send", { kind: "single", title: "Kosár", question: "Mehet?", upload: join(folder, "absent.png") }, /absent\.png.*ENOENT/)
    for (const name of ["review_get", "review_follow", "review_annotate"]) {
      yield* error(name, { review_id: "r-missing", ...(name === "review_annotate" ? { comment: reply } : {}) }, /r-missing: ismeretlen tétel/)
    }
    yield* error("review_withdraw", { review_id, reason: "" }, /reason[\s\S]*length of at least 1/)
    yield* error("decisions_search", { period: { from: "2026-02-31T12:00:00Z" } }, /period\.from:/)
    for (const [name, field] of [["submissions_list", "session_id"]] as const) {
      expect((yield* Effect.promise(() => call(rpc, name, { [field]: 42 }))).raw).toMatchObject({
        error: { code: -32602, message: `Invalid ${name} argument: ${field}` },
      })
      expect(yield* version).toEqual(before)
    }
    yield* error("submission_assign", { submission_id: "sub-a", session_id: "", issue: "" }, /^sub-a: munkamenet vagy issue megadása kötelező\.$/)
    yield* error("submission_assign", { submission_id: "sub-missing", ...targets }, /^sub-missing: a beküldés nem található\.$/)
  }))

it.live.each([true, false])("saves the round-one passage and withdrawal reason (include comment: %s)", (includeComment) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { address, settle } = yield* start(folder, 0, entries.server)
    yield* Effect.promise(() => mcpCall(address, folder, async (rpc) => {
      const review_id = await send(rpc, settle)
      const marker = { n: 1, note: "Röviden.", passage: { side: "before", quote: "Kosár" } }
      const args = { review_id, markers: [marker], ...(includeComment ? { comment: reply } : {}) }
      const { content } = message("Jelölés mentve.")
      if (includeComment) content.push(...message("Megjegyzés mentve.").content)
      check(await call(rpc, "review_annotate", args), { content })
      expect(await stimuli(address, review_id).snapshot(0)).toMatchObject({
        rounds: [{ n: 1 }],
        comments: includeComment ? [{ author: "agent", text: reply }] : [],
        markers: [{ ...marker, author: "agent", passage: { ...marker.passage, start: 0, end: 5 } }],
      })
      const reason = "A terv megváltozott."
      check(await call(rpc, "review_withdraw", { review_id, reason }), message("Tétel visszavonva."))
      expect(rows(folder, "SELECT status, withdrawal_reason FROM review_lifecycle WHERE review_id = ?", review_id))
        .toStrictEqual([{ status: "superseded", withdrawal_reason: reason }])
    }, entries.mcp))
  })))

it.live("repeats and replaces assignment and rejects invalid calls without writes", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* openSubmissionStore(folder, seedSubmissions(folder, false))
    const { address, settle } = yield* start(folder, 0, entries.server)
    let id = ""
    yield* Effect.promise(() => mcpCall(address, folder, async (rpc) => {
      id = await send(rpc, settle)
    }, entries.mcp))
    const rpc = yield* openSession<Rpc>((use) => withMcp(address, folder, "other", use, entries.mcp))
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
      yield* Effect.promise(() => mcpCall(address, folder, async (rpc) => {
        const id = await send(rpc, settle, { issue: outcome === "accepted" ? "SHOP-101" : "SHOP-102" })
        expect(await stimuli(address, id).decide(0, outcome)).toMatchObject({ outcome })
      }, entries.mcp))
    }
    yield* Effect.promise(() => withMcp(address, folder, "other", async (rpc) => {
      check(await call(rpc, "decisions_search", { outcome: "accepted" }), { content: [], structuredContent: { decisions: [{
        id: "D-0001", outcome: "accepted", optionLabel: "B", note: "Most jó.", reviewTitle: "Kosár gomb", at: afterSend(0),
      }] } })
      check(await call(rpc, "decisions_search", { outcome: "rejected" }), { content: [], structuredContent: { decisions: [] } })
    }, entries.mcp))
  })))
