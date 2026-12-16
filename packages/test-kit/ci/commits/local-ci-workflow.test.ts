import { readFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { verifyWorkflow } from "../../../../.github/scripts/commits/local-ci-workflow.ts"

it.effect("matches the repository workflow at the pinned digest", () => Effect.sync(() => {
  const contents = readFileSync(new URL("../../../../.github/workflows/ci.yml", import.meta.url), "utf8")
  expect(() => { verifyWorkflow(contents) }).not.toThrow()
  expect(() => { verifyWorkflow(contents.replace("26.13.1", "26.13.2")) }).toThrow("differs")
}))
