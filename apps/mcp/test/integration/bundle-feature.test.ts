import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { probeRunner } from "../../../../packages/test-kit/test/stdio/probe-runner.ts"

const run = promisify(execFile)
const probe = fileURLToPath(new URL("../../../../packages/test-kit/test/stdio/bundle-probe.ts", import.meta.url))

it.effect("starts a real stdio child with the bundled feature and removes the bundle", () => Effect.promise(async (signal) => {
  const bun = probeRunner(process.env.npm_execpath)
  const { stderr } = await run(bun, [probe], { signal })
  expect(stderr).toBe("")
}))
