import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { BunServices } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { afterEach, vi } from "vitest"
import { runDocker } from "../../src/process/docker.ts"

afterEach(() => { vi.unstubAllEnvs() })

it.live("drains both Docker streams and reports only the operation, recognized cause and exit status", () => Effect.gen(function* () {
  const folder = yield* Effect.acquireRelease(
    Effect.sync(() => mkdtempSync(join(tmpdir(), "docker-progress-"))),
    (directory) => Effect.sync(() => { rmSync(directory, { recursive: true }) }),
  )
  writeFileSync(join(folder, "docker"), `#!/bin/sh
echo "TS_AUTHKEY=sample-key"
echo "ERROR: failed to solve: no space left on device (password=sample-password)" >&2
exit 9
`, { mode: 0o700 })
  vi.stubEnv("PATH", `${folder}${delimiter}${process.env.PATH ?? ""}`)
  const failure = yield* runDocker("buildx build", "review-desk:test", ["--load"]).pipe(
    Effect.provide(BunServices.layer), Effect.flip,
  )
  expect(failure.code).toBe(9)
  expect(failure.command).toBe("docker buildx build review-desk:test (no space left on device)")
  expect(failure.message).not.toContain("sample-")
}))
