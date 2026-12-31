import { spawnSync } from "node:child_process"
import { resolve } from "node:path"
import { startLocal } from "@easter-review-desk/deployment-settings/deployment-settings"
import { localBuilder } from "@easter-review-desk/image-build/image-build"
import { BunServices } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect, Exit, Layer } from "effect"
import { stubCalls, stubTools } from "../support/stubs.ts"
import { terminal } from "../support/terminal.ts"

function expectCompose(files: string, outcome: "success" | "failure") {
  const calls = stubCalls()
  const name = calls[0]?.split(" ").at(-1)
  if (!name) throw new Error("Missing private builder name")
  expect(name).toMatch(/^rd-[a-f0-9-]+$/)
  expect(calls).toEqual([
    `docker buildx create --driver docker-container --driver-opt default-load=true --name ${name}`,
    `docker compose ${files} build --builder ${name}`,
    `docker buildx rm ${name}`,
    ...(outcome === "success" ? [`docker compose ${files} up -d --no-build --wait`] : []),
  ])
}

it.effect.each(["success", "failure"] as const)("releases the local builder on %s and preserves service images", outcome => Effect.gen(function* () {
  stubTools({ platform: "", archive: "", build: outcome === "failure" ? "compose" : undefined })
  const exit = yield* Effect.exit(startLocal(localBuilder, ["-f", "stack.yaml"]).pipe(Effect.provide(Layer.mergeAll(BunServices.layer, terminal([]).layer))))
  expect(Exit.isSuccess(exit)).toBe(outcome === "success")
  expectCompose("-f stack.yaml", outcome)
}))

it.effect.each(["success", "failure"] as const)("forwards the environment and both Compose files through the CLI on %s", outcome => Effect.sync(() => {
  stubTools({ platform: "", archive: "", build: outcome === "failure" ? "compose" : undefined })
  const files = ["--env-file", "apps/deploy/docker/local.env", "-f", "apps/deploy/docker/compose.yaml", "-f", "apps/deploy/docker/compose.postgres.yaml"]
  const { status, stderr } = spawnSync(process.execPath, ["apps/deploy/src/local-compose.ts", ...files], {
    cwd: resolve(import.meta.dirname, "../../../.."), encoding: "utf8", env: process.env,
  })
  expect(status, stderr).toBe(outcome === "success" ? 0 : 1)
  expectCompose(files.join(" "), outcome)
}))
