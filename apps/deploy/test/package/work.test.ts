import { terminal } from "../support/terminal.ts"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit } from "effect"
import { originalPath } from "../support/stubs.ts"
import { workFolder, WorkRoot } from "../../src/package/work.ts"
import { repositoryRoot } from "../../src/paths.ts"
import { config } from "../../src/settings.ts"
import { scenario, signIn } from "../support/deploy-run.ts"

const firstInstall = [...signIn, "", ""]
const status = () => execFileSync("git", ["status", "--ignored", "--porcelain"], { cwd: repositoryRoot, env: { ...process.env, PATH: originalPath }, encoding: "utf8" })

describe("the work folder", () => {
  it.effect("is the system temp folder by default", () => Effect.gen(function* () {
    expect(yield* WorkRoot).toBe(tmpdir())
  }))

  it.effect("rejects a temporary directory inside the checkout before removing anything", () => Effect.gen(function* () {
    const error = yield* Effect.flip(Effect.scoped(workFolder).pipe(Effect.provide(terminal([]).layer), Effect.provideService(WorkRoot, repositoryRoot)))
    expect(error.folder).toBe(join(repositoryRoot, config.output.workFolder))
  }))

  it.effect("replaces an earlier work folder, is owner-only, and keeps no secret after the run", () => Effect.gen(function* () {
    const { run, work } = scenario({ answers: firstInstall })
    mkdirSync(work, { recursive: true, mode: 0o755 })
    writeFileSync(join(work, "left-over"), "earlier run")
    writeFileSync(join(work, config.output.resticEnv), "RESTIC_PASSWORD=earlier\n")
    yield* run
    expect(statSync(work).mode & 0o777).toBe(config.output.directoryMode)
    expect(readdirSync(work).sort()).toEqual([config.output.compose, config.output.images, config.output.settings,
      config.output.serveDesk, config.output.serveHtml].sort())
  }))

  it.effect("removes the secrets also when the install fails", () => Effect.gen(function* () {
    const { run, work } = scenario({ answers: firstInstall, settings: { DB: "postgres" }, script: { buildCode: 1300 } })
    expect(Exit.isFailure(yield* Effect.exit(run))).toBe(true)
    for (const name of [config.output.authEnv, config.output.resticEnv, config.output.postgresPassword]) {
      expect(existsSync(join(work, name))).toBe(false)
    }
  }))

  it.effect("leaves no new file in the repository or the package folder, ignored files included", () => Effect.gen(function* () {
    const before = status()
    yield* scenario({ answers: firstInstall }).run
    expect(status()).toBe(before)
  }))
})
