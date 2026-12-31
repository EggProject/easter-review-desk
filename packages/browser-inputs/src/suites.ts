import { globSync } from "node:fs"
import { resolve } from "node:path"

export function browserSuites(): string[] {
  const root = resolve(import.meta.dirname, "../../test-kit/browser")
  // Playwright matches spec and test files case-insensitively.
  const tests = globSync("**/*", { cwd: root, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(spec|test)\.[cm]?[jt]sx?$/i.test(entry.name))
    .map((entry) => entry.parentPath.slice(root.length + 1).split("/")[0] ?? "")
  return [...new Set(tests)].sort()
}
