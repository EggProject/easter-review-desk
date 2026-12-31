import { localBuilder } from "@easter-review-desk/image-build/image-build"
import { BunServices } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect, Exit, Layer } from "effect"
import { startLocal } from "@easter-review-desk/deployment-settings/deployment-settings"
import { stubCalls, stubTools } from "../support/stubs.ts"
import { terminal } from "../support/terminal.ts"

it.effect.each(["success", "failure"] as const)("releases the local builder on %s and preserves service images", outcome => Effect.gen(function* () {
  stubTools({ platform: "", archive: "", build: outcome === "failure" ? "compose" : undefined })
  const exit = yield* Effect.exit(startLocal(localBuilder, ["-f", "stack.yaml"]).pipe(Effect.provide(Layer.mergeAll(BunServices.layer, terminal([]).layer))))
  const calls = stubCalls()
  const name = calls[0]?.split(" ").at(-1)
  if (!name) throw new Error("Missing private builder name")
  expect(Exit.isSuccess(exit)).toBe(outcome === "success")
  expect(calls).toEqual([
    `docker buildx create --driver docker-container --driver-opt default-load=true --name ${name}`,
    `docker compose -f stack.yaml build --builder ${name}`,
    `docker buildx rm ${name}`,
    ...(outcome === "success" ? ["docker compose -f stack.yaml up -d --no-build --wait"] : []),
  ])
}))
