import { lstatSync, readFileSync } from "node:fs"
import { browserFiles } from "./hosted-browser.ts"
import { isDeepStrictEqual } from "node:util"
import { readBrowserResults } from "../commits/local-ci-plan.ts"
import { positive } from "../config.ts"

export function verifyBrowser(report: unknown, suites: readonly string[], workers: number, expected?: string[], tests?: number) {
  if (!positive(workers) || !suites.length ||
      suites.some(suite => !/^[a-z0-9][a-z0-9-]*$/u.test(suite))) {
    throw new Error("Invalid browser group or worker count")
  }
  const files = new Set<string>()
  const observed = readBrowserResults(report, suites, suites.includes("ci-browser-smoke"), 0, undefined, workers, files)
  if (!isDeepStrictEqual([...files].sort(), [...(expected ?? browserFiles(suites))].sort())) throw new Error("Playwright files differ from the plan")
  if (tests !== undefined && (!positive(tests) || typeof report !== "object" || report === null || !("stats" in report) ||
      typeof report.stats !== "object" || report.stats === null || !("expected" in report.stats) || report.stats.expected !== tests)) {
    throw new Error("Playwright test count differs from the plan")
  }
  return observed
}

if (import.meta.main) {
  const [path, suites, workers] = process.argv.slice(2)
  if (!path || !suites || !lstatSync(path).isFile()) throw new Error("Missing Playwright report or suites")
  const report: unknown = JSON.parse(readFileSync(path, "utf8"))
  const list = readFileSync("browser-results/selected.txt", "utf8").trimEnd().split("\n")
  console.log("Verified browser suites", verifyBrowser(report, suites.split(" "), Number(workers), list, Number(process.env.BROWSER_TESTS)))
}
