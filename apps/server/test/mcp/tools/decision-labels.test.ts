import { noOptionLabel, type Decision } from "@easter-review-desk/domain-schemas/decision"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { globSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { mcpDecision } from "@easter-review-desk/hyper-transport/mcp/tools/decision-labels"

const rejection: Decision = {
  id: "D-1", reviewId: "r", reviewTitle: "Page", sessionId: "s", issueKey: "issue",
  outcome: "rejected", note: "Keep me", optionLabel: noOptionLabel, at: "2026-01-03T12:00:00Z",
}

it("restores only the historic MCP labels and preserves arbitrary text", () => {
  expect(mcpDecision(rejection)).toStrictEqual({ ...rejection, optionLabel: "Egyik sem" })
  for (const decision of [{ ...rejection, optionLabel: "" }, { ...rejection, optionId: "agent" }]) {
    expect(mcpDecision(decision)).toStrictEqual(decision)
  }
  const decision: Decision = {
    ...rejection, outcome: "accepted-with-changes", optionLabel: "", note: "",
    batch: { ok: 24, change: 2, notes: [
      { page: "A, B", width: 390, text: "One\ntwo" },
      { page: "X", width: 1280, mark: 2, text: "Keep {{n}}" },
    ] },
  }
  expect(mcpDecision(decision)).toStrictEqual({
    ...decision, optionLabel: "24 rendben, 2 változtatás kell",
    note: "A, B, 390: One\ntwo\nX, 1280, 2. jelölés: Keep {{n}}",
  })
})

const root = fileURLToPath(new URL("../../../../../", import.meta.url))
const sources = [
  "apps/server/src", "packages/hyper-transport/src", "packages/storage/src", "packages/review-operations/src",
  "packages/identity/src", "packages/event-delivery/src", "packages/submission-access/src",
]
const exceptions = new Set([
  "packages/storage/src/reviews/lifecycle/migrations/no-option-label.ts",
  "packages/storage/src/storage/migration-data.ts",
  "packages/storage/src/reviews/batch/migrations/batch-summary.ts",
  "packages/hyper-transport/src/mcp/tools/decision-labels.ts",
].map(file => join(root, file)))

function embeddedLabels(folder: string) {
  return globSync("**/*.ts", { cwd: folder }).filter(file => {
    if (exceptions.has(join(folder, file))) return false
    return /Egyik sem|rendben|változtatás kell|\. jelölés:/u.test(readFileSync(join(folder, file), "utf8"))
  })
}

it.effect("allows historic wording only in migrations, their data checks and the MCP adapter", () =>
  Effect.scoped(Effect.gen(function* () {
    for (const source of sources) expect(embeddedLabels(join(root, source)), source).toStrictEqual([])
    const folder = yield* tempFolder
    const source = readFileSync(join(root, "packages/review-operations/src/queries/search-decisions.ts"), "utf8")
    const file = join(folder, "search-decisions.ts")
    writeFileSync(file, source)
    expect(embeddedLabels(folder)).toStrictEqual([])
    writeFileSync(file, source + '\nexport const message = "rendben"\n')
    expect(embeddedLabels(folder)).toStrictEqual(["search-decisions.ts"])
  })))
