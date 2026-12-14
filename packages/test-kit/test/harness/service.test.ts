import { expect, it } from "@effect/vitest"
import { startService } from "../../src/browser/service.ts"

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
