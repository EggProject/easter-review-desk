import { execFileSync } from "node:child_process"
import { readdirSync } from "node:fs"
import { join } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { ci, controller, planner } from "../config.ts"

export function browserFiles(suites: readonly string[]) {
  return suites.flatMap(suite => {
    const paths = readdirSync(join(import.meta.dirname, "../../..", ci.root.testKit, "browser", suite), { recursive: true, encoding: "utf8" })
      .filter(file => /\.(spec|test)\.[cm]?[jt]sx?$/iu.test(file)).sort()
    if (suite === "theme-screens" && !isDeepStrictEqual(paths, [...controller.themeScreenFiles].sort())) {
      throw new Error("Theme screen files differ from the configuration")
    }
    if (!paths.length) throw new Error("Empty browser suite " + suite)
    return paths.map(path => suite + "/" + path)
  })
}

// Assign whole files by test count. Keep the headed smoke together in one report.
export function distributeBrowserFiles(suites: readonly string[], listing: string) {
  const counts = new Map<string, number>()
  let total = 0
  for (const match of listing.matchAll(/^  (.+?):\d+:\d+ › /gmu)) {
    const file = match[1]
    if (!file) throw new Error("Missing browser file")
    counts.set(file, (counts.get(file) ?? 0) + 1)
    total++
  }
  const summary = listing.trimEnd().match(/Total: (\d+) tests? in (\d+) files?$/u)
  if (!isDeepStrictEqual([...counts.keys()].sort(), browserFiles(suites).sort()) ||
      Number(summary?.[1]) !== total || Number(summary?.[2]) !== counts.size) {
    throw new Error("Playwright discovery differs from the selected files")
  }
  const units = suites.flatMap(suite => {
    const files = [...counts.keys()].filter(file => file.startsWith(suite + "/"))
    const tests = files.reduce((sum, file) => sum + (counts.get(file) ?? 0), 0)
    return tests <= planner.hostedBrowserTestsPerGroup || suite === "ci-browser-smoke"
      ? [{ suite, files, tests }]
      : files.map(file => ({ suite, files: [file], tests: counts.get(file) ?? 0 }))
  })
  const size = Math.min(units.length, planner.maxHostedBrowserGroups, Math.ceil(total / planner.hostedBrowserTestsPerGroup))
  const groups = Array.from({ length: size }, (_, index) => ({
    id: index + 1, suites: new Set<string>(), files: new Array<string>(), tests: 0,
  }))
  for (const unit of units.sort((left, right) => right.tests - left.tests)) {
    const group = groups.reduce((left, right) => left.tests <= right.tests ? left : right)
    group.suites.add(unit.suite)
    group.files.push(...unit.files)
    group.tests += unit.tests
  }
  return groups.map(group => ({ ...group, suites: [...group.suites].sort().join(" "), files: group.files.sort() }))
}

export function hostedBrowserMatrix(suites: readonly string[]) {
  if (!suites.length) return { include: [] }
  const listing = execFileSync(ci.root.bun, ["run", "--bun", "playwright", "test", "-c", "scripts/browser/playwright.config.ts",
    "--list", "--reporter=list", ...suites.map(suite => "browser/" + suite + "/")],
  { cwd: ci.root.testKit, encoding: "utf8", maxBuffer: planner.maxBufferBytes })
  return { include: distributeBrowserFiles(suites, listing) }
}
