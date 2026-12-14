import { execFileSync, spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"

const selector = fileURLToPath(new URL("../../../../.github/scripts/browser/select.ts", import.meta.url))
const evidence = "docs/evidence/fixture/cart.png"
const cases = [
  { name: "evidence only skips Chrome", path: evidence, tasks: [] },
  { name: "MCP only skips Chrome", path: "apps/mcp/src/index.ts", tasks: [] },
  { name: "quality placeholder skips Chrome", path: "scripts/quality/empty.ts", tasks: [] },
  {
    name: "contract selects its app, server and extension consumers",
    path: "packages/contract/src/domain/mark.ts",
    tasks: ["app-shell", "extension-capture", "image-crops", "intake-observation", "lifecycle-observation", "media-http"],
  },
  {
    name: "mark engine selects app and extension pictures",
    path: "packages/mark-engine/src/index.ts",
    tasks: ["app-shell", "extension-capture"],
  },
  {
    name: "shared Chrome loader selects its consumers",
    path: "packages/test-kit/src/browser/extension-loader.ts",
    tasks: ["ci-browser-smoke", "chrome-driver", "extension-capture"],
  },
  { name: "web selects app shell", path: "apps/web/src/nézet.tsx", tasks: ["app-shell"] },
  {
    name: "extension selects extension capture",
    path: "docs/extension/product/entrypoints/background.ts",
    tasks: ["extension-capture"],
  },
  {
    name: "server launch fixture selects the browser task that starts it",
    path: "apps/server/test/reviews/intake/serve.ts",
    tasks: ["intake-observation"],
  },
  {
    name: "shared cart selects the smoke and cart golden consumers",
    path: "docs/prototype/src/lib/sample-html.ts",
    tasks: ["ci-browser-smoke", "chrome-driver"],
  },
  {
    name: "prototype shell selects only the app shell",
    path: "docs/prototype/src/components/app-sidebar.tsx",
    tasks: ["app-shell"],
  },
  {
    name: "Playwright configuration selects every suite",
    path: "packages/test-kit/playwright.config.ts",
    tasks: ["ci-browser-smoke", "chrome-driver", "app-shell", "extension-capture", "image-crops", "intake-observation", "lifecycle-observation", "media-http"],
  },
]

function withHistory(use: (root: string, commit: () => string, write: (path: string) => void) => void) {
  return Effect.sync(() => {
    const root = mkdtempSync(join(tmpdir(), "browser-selection-"))
    const git = (...args: string[]) => execFileSync(
      "git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args],
      { cwd: root, encoding: "utf8" },
    ).trim()
    try {
      git("init", "-q")
      const commit = () => {
        git("add", "-A")
        git("commit", "-qm", "fixture")
        return git("rev-parse", "HEAD")
      }
      use(root, commit, (path) => {
        const file = join(root, path)
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, "fixture\n")
      })
    } finally {
      rmSync(root, { force: true, recursive: true })
    }
  })
}

function select(root: string, base: string, head: string) {
  return spawnSync("bun", [selector, base, head], { cwd: root, encoding: "utf8" })
}

function selected(stdout: string): string[] {
  return stdout.split("\n").filter((line) => line.startsWith("task ")).map((line) => line.slice(5))
}

it.effect.each(cases)("$name", ({ path, tasks }) =>
  withHistory((root, commit, write) => {
    write("README.md")
    const base = commit()
    write(path)
    const result = select(root, base, commit())

    expect(result.status, result.stderr).toBe(0)
    expect(selected(result.stdout)).toEqual(tasks)
    expect(result.stdout).toContain(`changed paths [${JSON.stringify(path)}]`)
    for (const task of tasks) {
      expect(result.stdout).toContain(`select ${task} for [${JSON.stringify(path)}]`)
    }
    if (tasks.length === 0) expect(result.stdout).toContain("skip ci-browser-smoke (no changed inputs)")
  }))

it.effect("uses the merge base and keeps both paths of a rename", () =>
  withHistory((root, commit, write) => {
    const webFile = "apps/web/src/index.ts"
    write(webFile)
    const fork = commit()
    write("packages/mark-engine/src/index.ts")
    const base = commit()
    execFileSync("git", ["checkout", "--detach", fork], { cwd: root, stdio: "ignore" })
    write(evidence)
    renameSync(join(root, webFile), join(root, evidence))
    const result = select(root, base, commit())

    expect(result.status, result.stderr).toBe(0)
    expect(selected(result.stdout)).toEqual(["app-shell"])
    expect(result.stdout).toContain(`select app-shell for [${JSON.stringify(webFile)}]`)
    expect(result.stdout).toContain(JSON.stringify(evidence))
  }))

it.effect("keeps Chrome off while verifying selector tests alone", () =>
  withHistory((root, commit, write) => {
    write("README.md")
    const base = commit()
    write("packages/test-kit/ci/browser/select.test.ts")
    const result = select(root, base, commit())

    expect(result.status, result.stderr).toBe(0)
    expect(selected(result.stdout)).toEqual([])
    expect(result.stdout).toContain("verify true")
  }))

it.effect("fails closed when the range is invalid or missing", () =>
  withHistory((root, commit, write) => {
    write("README.md")
    const head = commit()
    const invalid = select(root, "--help", head)
    const missing = select(root, "0".repeat(40), head)

    expect(invalid.status).toBe(2)
    expect(invalid.stderr).toContain("usage:")
    expect(missing.status).toBe(2)
    expect(missing.stderr).toContain("is not present")
    expect(selected(invalid.stdout + missing.stdout)).toEqual([])
  }))
