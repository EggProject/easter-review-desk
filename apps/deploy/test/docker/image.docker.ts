import { execFileSync } from "node:child_process"
import { describe, expect, it } from "@effect/vitest"
import { onTestFinished } from "vitest"
import { Effect } from "effect"
import { repositoryRoot, source } from "../../src/operations.ts"
import { buildLabel } from "@easter-review-desk/image-build/image-build"
import { withBuilder, removeTag } from "./builder.ts"
import { recordResource } from "./records.ts"
import { localEnv } from "./stack.ts"

describe("the app image", () => {
  it.effect.each(["linux/amd64", "linux/arm64"])("builds for %s, has that architecture and runs as a non-root user", (platform) => Effect.sync(() => {
    withBuilder((builder) => {
      const tag = `review-desk-app:${builder}`
      const released = recordResource("image", builder)
      onTestFinished(() => {
        removeTag(tag, builder)
        released()
      })
      execFileSync("docker", ["buildx", "build", "--builder", builder, "--label", buildLabel(builder), "--platform", platform, "--build-arg", `BUN_IMAGE=${localEnv.get("BUN_IMAGE") ?? ""}`,
        "-f", source("dockerfile"), "--load", "-t", tag, repositoryRoot], { stdio: "ignore" })
      expect(execFileSync("docker", ["image", "inspect", "--format", "{{.Os}}/{{.Architecture}}", tag], { encoding: "utf8" }).trim()).toBe(platform)
      expect(execFileSync("docker", ["run", "--rm", "--platform", platform, tag, "id", "-u"], { encoding: "utf8" }).trim()).not.toBe("0")
    })
  }))
})
