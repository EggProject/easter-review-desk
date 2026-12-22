import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"

// Walk real directories only. An unchanged copy is discarded with the private checkout.
export function retainEvidence(checkout: string, repository: string): string | undefined {
  const source = join(checkout, "docs/evidence")
  const original = join(repository, "docs/evidence")
  for (const folder of [checkout, repository]) {
    const docs = join(folder, "docs")
    if (lstatSync(docs, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`Unexpected evidence link: ${docs}`)
  }
  return retainFiles(source, original)
}

export function standaloneResults(checkout: string, args: readonly string[]) {
  // Only the private checkout is mounted. A caller's container path could disappear with --rm.
  const command: string[] = []
  for (let index = 0; index < args.length; index++) {
    const argument = args[index]
    if (argument === "--output") {
      const directory = args[++index]
      if (!directory || directory.startsWith("--")) throw new Error("Missing Playwright output directory")
    } else if (argument === "--output=") throw new Error("Missing Playwright output directory")
    else if (argument !== undefined && !argument.startsWith("--output=")) command.push(argument)
  }
  if (!command.some(arg => arg === "--trace" || arg.startsWith("--trace="))) command.push("--trace", "retain-on-failure")
  const source = mkdtempSync(join(checkout, "browser-results-"))
  return {
    command: [...command, "--output", `/repo/${basename(source)}`],
    retain: () => retainFiles(source),
  }
}

function retainFiles(source: string, original?: string): string | undefined {
  if (!existsSync(source)) return undefined
  let output: string | undefined
  function visit(relative: string) {
    const path = join(source, relative)
    const previous = original && join(original, relative)
    const entry = lstatSync(path)
    const baseline = previous ? lstatSync(previous, { throwIfNoEntry: false }) : undefined
    if (previous && baseline?.isSymbolicLink()) throw new Error(`Unexpected evidence link: ${previous}`)
    if (entry.isDirectory()) {
      for (const name of readdirSync(path)) visit(join(relative, name))
    } else {
      if (!entry.isFile()) throw new Error(`Invalid browser evidence: ${path}`)
      if (previous && baseline?.isFile() && entry.size === baseline.size && readFileSync(path).equals(readFileSync(previous))) return
      if (!original && basename(path) !== "trace.zip" && !path.endsWith("-diff.png")) return
      output ??= mkdtempSync(join(tmpdir(), "review-evidence-"))
      const target = join(output, "evidence", relative)
      mkdirSync(dirname(target), { recursive: true })
      renameSync(path, target)
    }
  }
  try {
    visit("")
    return output && join(output, "evidence")
  } catch (error) {
    if (output) rmSync(output, { recursive: true, force: true })
    throw error
  }
}
