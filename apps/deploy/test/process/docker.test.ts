import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { BunServices } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { afterEach, vi } from "vitest"
import { runDocker } from "@easter-review-desk/image-build/image-build"

const failDocker = Effect.fnUntraced(function* (output: string) {
  const folder = yield* Effect.acquireRelease(
    Effect.sync(() => mkdtempSync(join(tmpdir(), "docker-progress-"))),
    (directory) => Effect.sync(() => { rmSync(directory, { recursive: true }) }),
  )
  writeFileSync(join(folder, "output"), output)
  writeFileSync(join(folder, "docker"), `#!/bin/sh\ncat "${folder}/output" >&2\nexit 1\n`, { mode: 0o700 })
  vi.stubEnv("PATH", `${folder}${delimiter}${process.env.PATH ?? ""}`)
  return yield* runDocker("buildx build", "review-desk:test", ["--load"]).pipe(Effect.provide(BunServices.layer), Effect.flip)
})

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

it.live("names the failed Dockerfile stage and the missing package without echoing the instruction", () => Effect.gen(function* () {
  const failure = yield* failDocker(`#13 7.357   ResolveMessage: Cannot find package 'vite-module-runner:import-meta-resolve' imported from /src/apps/web/vite.config.ts
------
 > [build 4/4] RUN TOKEN=sample-token bun run build:
ERROR: failed to solve: process "/bin/sh -c TOKEN=sample-token bun run build" did not complete successfully: exit code: 1
`)
  expect(failure.command).toBe("docker buildx build review-desk:test (build 4/4: Cannot find package 'vite-module-runner:import-meta-resolve')")
}))

it.live("names only the failed stage when the cause is unknown", () => Effect.gen(function* () {
  const failure = yield* failDocker(" > [linux/amd64 runtime 3/15] COPY --from=deps /src/package.json ./package.json:\nunexpected sample-secret\n")
  expect(failure.command).toBe("docker buildx build review-desk:test (linux/amd64 runtime 3/15)")
}))

it.live.each([
  { line: `Rolldown failed to resolve import "@scope/missing/entry" from "/src/apps/web/src/main.tsx".`, cause: ` (failed to resolve import "@scope/missing/entry")` },
  { line: "Cannot find module 'https://user:sample-password@host/entry.js' from '/src/entry.ts'", cause: "" },
  { line: "Cannot find module 'user:sample-password@host/entry.js' from '/src/entry.ts'", cause: "" },
])("keeps a missing import and never an address with credentials: $line", ({ line, cause }) => Effect.gen(function* () {
  const failure = yield* failDocker(line + "\n")
  expect(failure.command).toBe("docker buildx build review-desk:test" + cause)
}))
