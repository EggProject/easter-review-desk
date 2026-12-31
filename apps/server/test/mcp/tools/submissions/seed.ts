import type { Submission } from "@easter-review-desk/domain-schemas/submission"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { stagePictures } from "@easter-review-desk/review-operations/submission-pictures"
import { encodeMarks } from "@easter-review-desk/review-operations/submission-rows"
import { expectSiblings } from "../../../storage/publication.ts"
import { cartSubmission } from "../../../submissions/cart.ts"

export const targets = { session_id: "worker-27", issue: "SHOP-101" }
export const savedTargets = { sessionId: targets.session_id, issueKey: targets.issue }
const cartNote = "A kosár ikon."

export const seedSubmissions = Effect.fnUntraced(function* (folder: string, controls: boolean) {
  const { marks: [first, second] } = yield* Effect.promise(cartSubmission)
  if (!first || !second) throw new Error("Missing submission pictures")
  const sample = (id: string, pageTitle: string, marks: Submission["marks"]): Submission => ({
    id, pageTitle, pageUrl: `https://shop.example/${id}`, sentAt: "2026-03-02T10:00:00Z", marks,
  })
  const unassigned = [
    sample("sub-a", "Kosár", [{ ...second, note: cartNote, color: "green" }]),
    sample("sub-b", "Termék", [{ ...second, note: "A termék ára." }]),
    sample("sub-c", "Fizetés", [{ ...second, note: "A szállítási díj." }, { ...first, note: "" }]),
  ]
  const initial = controls ? [
    ...unassigned,
    { ...sample("sub-issue", "Feladat", [second]), issueKey: targets.issue },
    { ...sample("sub-session", "Munkamenet", [second]), sessionId: targets.session_id },
  ] : unassigned
  const sql = yield* SqlClient.SqlClient
  const fs = yield* FileSystem.FileSystem
  for (const { id, pageTitle, pageUrl, sentAt, marks, sessionId, issueKey } of initial) {
    const stored = yield* stagePictures(folder, id, marks)
    expectSiblings(stored.staged, stored.destination)
    yield* fs.rename(stored.staged, stored.destination)
    yield* sql`
      INSERT INTO submission (id, page_title, page_url, sent_at, marks, session_id, issue_key)
      VALUES (${id}, ${pageTitle}, ${pageUrl}, ${sentAt}, ${encodeMarks(stored.marks)}, ${sessionId ?? null}, ${issueKey ?? null})
    `
  }
  return unassigned
})
