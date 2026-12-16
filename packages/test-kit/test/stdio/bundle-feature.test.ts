import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"

const run = promisify(execFile)
const probe = fileURLToPath(new URL("./bundle-probe.ts", import.meta.url))

it.effect.each([
  { scenario: "success", title: "starts a real stdio child with the bundled feature and removes the bundle" },
  { scenario: "failure", title: "returns build diagnostics and removes the folder after failed setup" },
  { scenario: "duplicate", title: "rejects a build without two distinct entries and removes the folder" },
])("$title", ({ scenario }) => Effect.promise(async () => {
  const { stderr } = await run("bun", ["run", probe, scenario], { timeout: 5000 })
  expect(stderr).toBe("")
}))
