import { config, deploymentLayer, deployRoot, repositoryRoot } from "../../src/operations.ts"
import { terminal } from "../support/terminal.ts"
import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit } from "effect"
import { imageBuild } from "@easter-review-desk/image-build/image-build"
import { WorkRoot } from "@easter-review-desk/deployment-settings/deployment-settings"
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
    const error = yield* Effect.flip(Effect.scoped(imageBuild.workFolder).pipe(Effect.provide(terminal([]).layer), Effect.provide(deploymentLayer), Effect.provideService(WorkRoot, repositoryRoot)))
    expect(error.folder).toBe(join(repositoryRoot, config.output.workFolder))
  }))

  it.effect("isolates concurrent packages, including their secrets and archives", () => Effect.gen(function* () {
    const acquire = imageBuild.workFolder.pipe(Effect.provide(terminal([]).layer), Effect.provide(deploymentLayer))
    const first = yield* acquire
    expect(statSync(first).mode & 0o777).toBe(config.output.directoryMode)
    writeFileSync(join(first, config.output.images), "first package")
    const second = yield* Effect.scoped(Effect.gen(function* () {
      const folder = yield* acquire
      expect(folder).not.toBe(first)
      writeFileSync(join(folder, config.output.resticEnv), "RESTIC_PASSWORD=temporary")
      writeFileSync(join(folder, config.output.images), "second package")
      return folder
    }))
    expect(existsSync(second)).toBe(false)
    expect(readFileSync(join(first, config.output.images), "utf8")).toBe("first package")
  }))

  it.effect("removes its package after upload and leaves previous work intact", () => Effect.gen(function* () {
    const { run, work, workRoot } = scenario({ answers: firstInstall })
    const previous = join(workRoot, config.output.workFolder)
    mkdirSync(previous)
    writeFileSync(join(previous, "left-over"), "earlier run")
    yield* run
    expect(existsSync(work())).toBe(false)
    expect(readdirSync(workRoot)).toEqual([config.output.workFolder])
    expect(readFileSync(join(previous, "left-over"), "utf8")).toBe("earlier run")
  }))

  it.effect("removes the secrets and failed package when installation fails", () => Effect.gen(function* () {
    const { run, work } = scenario({ answers: firstInstall, settings: { DB: "postgres" }, script: { buildCode: 1300 } })
    expect(Exit.isFailure(yield* Effect.exit(run))).toBe(true)
    expect(existsSync(work())).toBe(false)
  }))

  it("keeps the whole checkout intact during a complete installation, including ignored paths", () => {
    const sandbox = mkdtempSync(join(tmpdir(), "deploy-copy-"))
    try {
      // Put third-party modules outside the measured checkout. All workspace imports
      // must resolve to the copied sources, including imports between the packages.
      const parent = join(sandbox, "workspace")
      const checkout = join(parent, "checkout")
      const folder = join(checkout, "apps/deploy")
      mkdirSync(folder, { recursive: true })
      symlinkSync(join(repositoryRoot, "node_modules"), join(sandbox, "node_modules"), "dir")
      const modules = join(parent, "node_modules")
      mkdirSync(modules)
      symlinkSync(join(checkout, "packages"), join(modules, "@easter-review-desk"), "dir")
      const packages = ["packages/deployment-settings", "packages/image-build", "packages/upgrade-checks"]
      for (const workspace of packages) {
        for (const file of ["package.json", "src"]) {
          cpSync(join(repositoryRoot, workspace, file), join(checkout, workspace, file), { recursive: true })
        }
      }
      for (const workspace of ["apps/deploy", ...packages]) {
        const installed = join(repositoryRoot, workspace, "node_modules")
        for (const name of readdirSync(installed)) {
          if (name.startsWith(".") || existsSync(join(modules, name))) continue
          symlinkSync(join(installed, name), join(modules, name), "dir")
        }
      }
      for (const path of ["package.json", "config.json", "src", "test/support", ...Object.values(config.sources)]) {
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
