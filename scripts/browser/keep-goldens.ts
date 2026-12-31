import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs"
import { dirname, join } from "node:path"
import { config } from "@easter-review-desk/browser-harness/config"

const template = config.playwright.snapshotPathTemplate
export const goldenFolder = join("packages/test-kit", template.slice(0, template.indexOf("{testFileDir}")))

// An update run writes into the private checkout of a standalone run, so its goldens are copied back from there.
// Recursive listing: https://nodejs.org/api/fs.html#fsreaddirsyncpath-options
/** Copies the goldens of an update run from its private checkout and reports every file and the exit code. */
export function keepGoldens(source: string, target: string, suites: readonly string[], code: number): string[] {
  const lines: string[] = []
  for (const suite of suites) {
    const folder = join(goldenFolder, suite)
    const from = join(source, folder)
    if (!existsSync(from)) {
      lines.push(`no goldens ${folder}`)
      continue
    }
    for (const name of readdirSync(from, { recursive: true, encoding: "utf8" }).sort()) {
      const file = join(from, name)
      if (!statSync(file).isFile()) continue
      const destination = join(target, folder, name)
      const bytes = readFileSync(file)
      const state = !existsSync(destination) ? "added" : bytes.equals(readFileSync(destination)) ? "unchanged" : "updated"
      if (state !== "unchanged") {
        mkdirSync(dirname(destination), { recursive: true })
        copyFileSync(file, destination)
      }
      lines.push(`${state} ${join(folder, name)}`)
    }
  }
  lines.push(`snapshot update exited with code ${String(code)}`)
  return lines
}
