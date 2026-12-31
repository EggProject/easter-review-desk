import { readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"

const nonJsonPidFile = join(tmpdir(), "review-desk-service-non-json.pid")

it("resolves the parsed first line and stops the running service", async () => {
  const service = await startService("packages/test-kit/test/harness/service-fixtures/prints-and-waits.ts")
  expect(service.line).toEqual({ kind: "prints-and-waits" })
  await expect(service.stop()).resolves.toBeUndefined()
  await expect(service.stop()).resolves.toBeUndefined()
})

it("rejects when the service ends before its first line", async () => {
  await expect(startService("packages/test-kit/test/harness/service-fixtures/exits-without-line.ts")).rejects.toThrow(
    /ended before its first line/,
  )
})

it("ends the service when its first line is not JSON", async () => {
  await expect(startService("packages/test-kit/test/harness/service-fixtures/prints-non-json-and-waits.ts")).rejects.toThrow(SyntaxError)
  const pid = Number(readFileSync(nonJsonPidFile, "utf8"))
  expect(() => process.kill(pid, 0)).toThrow()
  rmSync(nonJsonPidFile, { force: true })
})
