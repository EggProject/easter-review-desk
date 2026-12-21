import { terminal } from "../support/terminal.ts"
import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit } from "effect"
import { workFolder, WorkRoot } from "../../src/package/work.ts"
import { deployRoot, repositoryRoot } from "../../src/paths.ts"
import { config } from "../../src/settings.ts"
import { scenario, signIn } from "../support/deploy-run.ts"

const firstInstall = [...signIn, "", ""]
// Compare every path and file byte, including ignored files and empty folders.
const inventory = (root: string) => readdirSync(root, { recursive: true, encoding: "utf8" }).sort().map((name) => {
  const path = join(root, name)
  return [name, statSync(path).isFile() ? createHash("sha256").update(readFileSync(path)).digest("hex") : null]
})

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
    for (const name of [config.output.authEnv, config.output.resticEnv, config.output.tailscaleEnv, config.output.postgresPassword]) {
      expect(existsSync(join(work, name))).toBe(false)
    }
  }))

  it("keeps the whole checkout intact during a complete installation, including ignored paths", () => {
    const sandbox = mkdtempSync(join(tmpdir(), "deploy-copy-"))
    try {
      // Both dependency trees live outside the measured copy, just as a hoisted dependency would.
      const parent = join(sandbox, "workspace")
      const checkout = join(parent, "checkout")
      const folder = join(checkout, "apps/deploy")
      mkdirSync(folder, { recursive: true })
      symlinkSync(join(repositoryRoot, "node_modules"), join(sandbox, "node_modules"), "dir")
      symlinkSync(join(deployRoot, "node_modules"), join(parent, "node_modules"), "dir")
      for (const path of ["package.json", "config.json", "locales", "src", "test/support", ...Object.values(config.sources)]) {
        cpSync(join(deployRoot, path), join(folder, path), { recursive: true })
      }
      cpSync(join(repositoryRoot, ".gitignore"), join(checkout, ".gitignore"))
      const before = inventory(checkout)
      execFileSync(process.execPath, ["test/support/install-in-copy.ts"], {
        cwd: folder, env: { ...process.env, TMPDIR: sandbox },
      })
      expect(inventory(checkout)).toEqual(before)
    } finally {
      rmSync(sandbox, { recursive: true, force: true })
    }
  })
})
