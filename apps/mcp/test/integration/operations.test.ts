import { Database } from "bun:sqlite"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { tools } from "@easter-review-desk-mcp/contract/mcp/tools"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { openSubmissionStore } from "../../../server/test/submissions/store.ts"
import { rows } from "../../../server/test/tasks/database.ts"
import { instant, reply, stimuli } from "../tools/follow/stimuli.ts"
import { savedTargets, seedSubmissions, targets } from "../tools/submissions/seed.ts"
import { call, check, message, send } from "./calls.ts"
import { start, windowCall } from "./runtime.ts"
import { body, withMcp, type Rpc } from "./wire.ts"

async function invalid(rpc: Rpc, folder: string, review_id: string) {
  const db = new Database(join(folder, "store.sqlite"), { readonly: true })
  try {
    const media = join(folder, "media")
    const version = async () => ({
      database: db.query("PRAGMA data_version").get(),
      media: await Promise.all((await readdir(media, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)).sort()
        .map(async (path) => ({ path, bytes: await readFile(path) }))),
    })
    const before = await version()
    const error = async (name: string, args: object, reason: RegExp) => {
      const text: unknown = expect.stringMatching(reason)
      expect(body(await call(rpc, name, args))).toMatchObject({
        isError: true, content: [{ type: "text", text }],
      })
      expect(await version(), name).toEqual(before)
    }
    await error("review_send", { kind: "single", title: "Kosár", question: "Mehet?", upload: join(folder, "absent.png") }, /absent\.png.*ENOENT/)
    for (const name of ["review_get", "review_follow", "review_annotate"]) {
      await error(name, { review_id: "r-missing", ...(name === "review_annotate" ? { comment: reply } : {}) }, /r-missing: ismeretlen tétel/)
    }
    await error("review_withdraw", { review_id, reason: "" }, /reason[\s\S]*length of at least 1/)
    await error("decisions_search", { period: { from: "2026-02-31T12:00:00Z" } }, /period\.from:/)
    for (const [name, field] of [["desk_open", "screen"], ["submissions_list", "session_id"]] as const) {
      expect((await call(rpc, name, { [field]: 42 })).raw).toMatchObject({
        error: { code: -32602, message: `Invalid ${name} argument: ${field}` },
      })
      expect(await version()).toEqual(before)
    }
    await error("submission_assign", { submission_id: "sub-a", session_id: "", issue: "" }, /^sub-a: munkamenet vagy issue megadása kötelező\.$/)
    await error("submission_assign", { submission_id: "sub-missing", ...targets }, /^sub-missing: a beküldés nem található\.$/)
  } finally {
    db.close()
  }
}

it.live.each([true, false])("saves the round-one passage and withdrawal reason (include comment: %s)", (includeComment) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { address } = yield* start(folder)
    yield* Effect.promise(() => windowCall(address, folder, async (rpc) => {
      const review_id = await send(rpc)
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
    }))
  })))

it.live("opens decisions, repeats and replaces assignment and rejects invalid calls without writes", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* openSubmissionStore(folder, seedSubmissions(folder, false))
    const { address } = yield* start(folder)
    yield* Effect.promise(() => windowCall(address, folder, async (rpc) => {
      check(await call(rpc, "desk_open", { screen: "decisions" }), message("Megnyitva."))
    }, true))
    let id = ""
    yield* Effect.promise(() => windowCall(address, folder, async (rpc) => {
      id = await send(rpc)
    }))
    yield* Effect.promise(() => withMcp(address, folder, "other", async (rpc) => {
      const list = async (args: object) => Schema.decodeUnknownSync(tools.submissions_list.result)(
        body(await call(rpc, "submissions_list", args)),
      ).structuredContent.submissions
      const [first] = await list({})
      expect(first).toMatchObject({ id: "sub-a", pageTitle: "Kosár" })
      expect(first).not.toHaveProperty("sessionId")
      expect(first).not.toHaveProperty("issueKey")
      const assign = async (args: object) => {
        check(await call(rpc, "submission_assign", { submission_id: "sub-a", ...args }), message("Hozzárendelve."))
      }
      for (let attempt = 0; attempt < 2; attempt++) {
        await assign(targets)
        expect(await list(targets)).toMatchObject([{ id: "sub-a", ...savedTargets }])
      }
      await invalid(rpc, folder, id)
      expect(await list(targets)).toMatchObject([{ id: "sub-a", ...savedTargets }])
      await assign({ issue: "SHOP-102" })
      const replaced = await list({ issue: "SHOP-102" })
      expect(replaced).toMatchObject([{ id: "sub-a", issueKey: "SHOP-102" }])
      expect(replaced[0]).not.toHaveProperty("sessionId")
      expect(await list(targets)).toStrictEqual([])
      expect(await list({ issue: "SHOP-999" })).toStrictEqual([])
    }))
  })))

it.live("finds the saved decision from another session and excludes the other outcome", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { address } = yield* start(folder)
    for (const outcome of ["accepted", "accepted-with-changes"] as const) {
      yield* Effect.promise(() => windowCall(address, folder, async (rpc) => {
        const id = await send(rpc, { issue: outcome === "accepted" ? "SHOP-101" : "SHOP-102" })
        expect(await stimuli(address, id).decide(0, outcome)).toMatchObject({ outcome })
      }))
    }
    yield* Effect.promise(() => withMcp(address, folder, "other", async (rpc) => {
      check(await call(rpc, "decisions_search", { outcome: "accepted" }), { content: [], structuredContent: { decisions: [{
        id: "D-0001", outcome: "accepted", optionLabel: "B", note: "Most jó.", reviewTitle: "Kosár gomb", at: instant(0),
      }] } })
      check(await call(rpc, "decisions_search", { outcome: "rejected" }), { content: [], structuredContent: { decisions: [] } })
    }))
  })))
