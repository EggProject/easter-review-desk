import { execFileSync } from "node:child_process"
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { repositoryRoot, source } from "../../src/paths.ts"
import { localEnv } from "./stack.ts"

describe("the app image", () => {
  it.effect.each(["linux/amd64", "linux/arm64"])("builds for %s, has that architecture and runs as a non-root user", (platform) => Effect.sync(() => {
    const tag = `review-desk-app:test-${platform.replace("/", "-")}`
    execFileSync("docker", ["buildx", "build", "--platform", platform, "--build-arg", `BUN_IMAGE=${localEnv.get("BUN_IMAGE") ?? ""}`,
      "-f", source("dockerfile"), "--load", "-t", tag, repositoryRoot], { stdio: "ignore" })
    expect(execFileSync("docker", ["image", "inspect", "--format", "{{.Os}}/{{.Architecture}}", tag], { encoding: "utf8" }).trim()).toBe(platform)
    expect(execFileSync("docker", ["run", "--rm", "--platform", platform, tag, "id", "-u"], { encoding: "utf8" }).trim()).not.toBe("0")
  }))
})
